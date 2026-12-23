# Запрос от команды mockup: правила СКУД — параметры команды, действие и событие системы, шаблон, фаза, состояние и детали события (vms.acs/1 1.5, vms.camera/1 1.18, пробелы F251, F265) — проверить

2026-12-18 · коммиты `b04514e7`, `346091d6`, `04e63c1a`, `4bccbf80` · от команды mockup

Кому: w2c, ngp, владелец контракта

**Статус: в работе** — [ответ](2026-12-18-163329Z-mockup-acs-rules-done-response.md): разделы ngp и владельца; впереди w2c

## Что мы сделали

Мы закрываем группу 3 «Правила СКУД» раздела pos отчёта о пробелах против Axxon One (прототип 177). Версия контракта не меняется: `api/openapi.json` мы не трогали. Прежние запросы дают прежние ответы, кроме мест из раздела «Сверх запросов».

- Профиль `vms.acs/1` 1.5 ([`api/profiles/vms.acs.json`](../profiles/vms.acs.json)): в `unitOptions[]` — `commands: [{id, params: [Param]}]` и `eventParams: [Param]`; свойство единицы `commands` (только чтение). `Param` — `{key, name, type: string|number, options?, min?, max?, required?}`.
- Профиль `vms.camera/1` 1.18 ([`api/profiles/vms.camera.json`](../profiles/vms.camera.json)): та же схема `unitOptions` у камеры получила `commands` и `eventParams` (камера-домофон несёт шаблоны СКУД).
- Схемы видов — `api/fixtures/demo.json`: у `acfa` — действие `unit` и событие `unit`; действие `unit` — `parameters` (`additionalProperties: string | number`); событие `unit` — `model`, `phase` (`momentary`, `began`, `ended`, `periodical`), `state` (`normal`, `warning`, `alarm`, `failure`).
- Договорённость — `api/BACKEND.md`, абзац о правилах СКУД.
- Тесты: `tests/api-devices.js` — «СКУД (1.5, F251)…», «СКУД (1.5, F265)…», слой `profile:vms.acs/1`, `since: "1.5"`. Итого 812 тестов (`api/TESTS.md`).

## Что проверить: w2c и ngp

1. **Параметры команды (F251).** Шаг правила `unit` несёт `params: {operation, parameters: {<key>: значение}}`. Ключи и типы — из `commands[]` шаблона цели (или из `commands` самой единицы). Отказ у включённого правила: `422 VALIDATION_FAILED`, `field: steps/<i>/params/parameters/<key>`, `params.reason`: `unknown`, `type`, `range`, `option`, `required`. В `POST /rules/update` при включении — строка `failed {ruleId, code: VALIDATION_FAILED}` без `field`. Выключенное правило сервер сохраняет без этой проверки. При запуске плохой параметр — причина шага `unit.parameter`. Так в Axxon One `AcfaPerformAction.parameters` по `Action.input` (`PropertyDescriptor`).
2. **Действие на системе (F251).** У корня `acfa` теперь `operations: ["alarm", "resetAlarm"]` и `commands` `alarm(text)`. Действие `unit` у вида `acfa` — только шагом правила. Есть ли у вас такие команды у системы или контроллера; если нет — профиль позволяет их не объявлять.
3. **Шаблон события (F265).** Событие `unit` несёт `model` — шаблон объекта (нет — сервер ставит его сам), `phase` (нет — `momentary`), `state`. В Axxon One это `AcfaMacroCondition.event.internal_type`, `phase`, `state.type`.
4. **Детали события (F265).** `eventParams` шаблона — ключи деталей события. Триггер сравнивает их через `match`: равенство, `{min, max}`, `{contains: [...]}`. Сервер судит только `type`; `options`, `min`, `max`, `required` — подсказка клиенту. С `kinds` триггера ключ ищется только в шаблонах этих видов. Отказы — `range`, `text`. В Axxon One это `ACFAEvent.details` (`SpecialFilter`).
5. **Цель триггера — система.** Триггер `unit` с одиночной целью `acfa` (по uid) слышит событие самого объекта и его потомков из видов `kinds`. Область систему не раскрывает, если `kinds` триггера не состоят только из `acfa`; шагу `unit` — никогда. Группы и `exclude` — как раньше.

## Что проверить: владелец контракта (встроенный сервер)

1. `api/rule-engine.js`: `covers(t, u, kinds, event)` — четвёртый аргумент `event`; хук профиля `ruleCovers` (одиночная цель слышит потомков). Хук `ruleSingle(code, kind)` и `groupKinds`/`nodes(t, kinds, code, named)`: вид с `ruleSingle` область не раскрывает (выше, п. 5). Кэш `hasHook` сбрасывается при смене списка видов.
2. `api/rule-engine.js`: хук `ruleStep` — при запуске и повторе шага (проверка параметров, причина `unit.parameter`).
3. `api/server.js`: `unitParamsProblem` в `ruleProblem` (только при `enabled`) и при включении в `POST /rules/update` (тот же порядок проверок); `rangeProblem` для деталей; `eventFill` в `POST /test/events` и в событии единицы.
4. `api/profiles.js`: `commandParamsProblem`, `eventParamIs`, `eventFill`, хуки `ruleStep`, `ruleCovers`, `ruleSingle`.
5. Набор `large` давал тайм-аут Chrome (300 с в `run_api_tests.py`) и до правки, на `6da4c00c`: правка его не вызвала.

## Сверх запросов

- Набор `demo`: команды шаблонов — `tmpl.door` «Открыть» (`time` 1–60, «Время открытия, с»), «Заблокировать» (`reason`); `tmpl.zone` и `tmpl.opc.alarm` «На охрану» (`mode`, варианты «Полная» и «Периметр», обязательно). Детали событий: дверь — номер карты и направление, считыватель — номер карты и человек. У «OPC DA сервер АСУ ТП» — шаблон «Аналоговый тег» (`tmpl.opc.analog`, деталь `tagValue`, число) и единица «Котёл 1 — давление».
- Старое правило набора, которое называло событие `unit` у `acfa` и раньше не срабатывало, теперь срабатывает: имя его — в журнале запусков. Если это мешает — скажите.
- Прямой вызов действия `alarm` на системе вне правила по-прежнему даёт `404` (пути действия нет); мы не меняли его на `409`.
- Отказ по параметру шага — код `VALIDATION_FAILED`, а не `NOT_SUPPORTED`: так поле можно назвать в `field`.
