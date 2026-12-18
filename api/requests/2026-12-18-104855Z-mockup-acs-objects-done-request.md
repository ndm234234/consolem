# Запрос от команды mockup: объекты СКУД — шаблоны зон, ссылка в настройке шаблона, камеры объекта, право `acfa:CONF` (vms.acs/1 1.4, пробелы C35, F248, G1, F247) — проверить

2026-12-18 · коммит `c14461e2` · от команды mockup

Кому: w2c, ngp, владелец контракта

**Статус: новый**

## Что мы сделали

Мы закрываем группу 2 «Объекты СКУД» раздела pos отчёта о пробелах против Axxon One (прототип 175). Версия контракта не меняется: `api/openapi.json` мы не трогали. Мы только добавили поля и значения; прежние запросы дают прежние ответы.

- Профиль `vms.acs/1` 1.4 ([`api/profiles/vms.acs.json`](../profiles/vms.acs.json)): `cameras`; в `unitOptions` — типы `acfa_zone`, `acfa_zonegroup` и поля строки `properties`: `name`, `ref`, `multiple`; у корня системы снова `login`, `password`, `port` (их сняли в 1.1 только из профиля, в схеме вида они были). `uses`: `vms.camera/1` 1.0.
- Схемы видов — `api/fixtures/demo.json`: `cameras` у `acfa`, `acfa_sensor`, `acfa_lock`, `acfa_fence`, `acfa_zone`, `acfa_zonegroup`; `model` у зоны и группы зон; `examples` модели для производителей MQTT, OPC DA, RISCO, FaceID.
- Договорённость — `api/BACKEND.md`, «Объекты СКУД: шаблоны зон, ссылки, камеры, право настройки».
- Тесты: `tests/api-devices.js` — «СКУД (1.4, C35)…», «СКУД (1.4, F248)…», «СКУД (1.4, G1)…»; `tests/api-access.js` — «Права вошедшего, СКУД (vms.acs/1 1.4, F247)…». Слой `profile:vms.acs/1`, `since: "1.4"`.

## Что проверить: w2c и ngp

1. **Шаблоны зон (C35).** `unitOptions[].type` принимает `acfa_zone` и `acfa_zonegroup`. Шаблон зоны в `unitOptions` системы открывает вид в `GET /units/{uid}/creatable`; без шаблона — `allowed: false`, `NOT_SUPPORTED`, как раньше. У зоны и группы есть `model` (шаблон, `x-immutable`). Шаблон другого вида — `422 VALIDATION_FAILED`, `field: /properties/model`, как у других единиц.
2. **Ссылка в настройке шаблона (F248).** Строка `unitOptions[].properties[]` может нести `name` (подпись), `ref: {kinds?, models?, under?}` и `multiple`. Значение — в `properties.properties[key]`: uid, с `multiple` — массив uid. Цель — объект той же системы СКУД, вида из `kinds` и с шаблоном из `models`. `under` — шаблон или вид предка: цель — потомок ближайшего такого предка единицы; без `under` — вся система. Сама единица — не цель. Так устроены ограничения `ReferencePropertyAttribute` в Axxon One.
3. **Отказы ссылки.** При создании и правке — `422 VALIDATION_FAILED`, `field: /properties/properties/<key>`, `params.reason`: `type`, `duplicate`, `unknown`, `self`, `wrongKind`, `wrongModel`, `otherSystem`, `outside`; `params.uid` — цель. Цель удалили — ссылка снимается, из массива уходит uid; откат удаления её возвращает. Шаблонов со ссылками у вас может не быть: тогда ничего не меняется.
4. **Кандидаты ссылки.** Отдельного пути нет. Клиент поднимается по `parentId` к ближайшему предку `under` (без `under` — к корню системы), читает его потомков (`GET /units?parentId=…`) и оставляет объекты из `kinds` и `models`. Хватит ли вам этого, или нужен путь кандидатов.
5. **Камеры объекта (G1).** `cameras` — до 16 uid, `x-ref` на `vms.camera/1`, `onDelete: clear`. Первая камера — основная. Повтор, неизвестный uid, не камера — `422 VALIDATION_FAILED`, `field: /properties/cameras`, `params.reason`: `duplicate`, `unknown`, `notCamera`. Объекты СКУД камеры — `GET /units?ref=<uid камеры>&implements=vms.acs/1`.
6. **`login`, `password`, `port` у корня.** Это прежние поля схемы вида `acfa`; профиль снова их называет: их показывает карточка системы.

## Что проверить: владелец контракта (встроенный сервер)

1. `api/server.js`, `deniedOf`: объекту СКУД (вид с `vms.acs/1` и классом доступа `acfa`) функции `DEVICES_SETUP` мало — нужен ещё уровень `CONF` класса `acfa` на сам объект. Без него `Unit.denied` называет `edit` и `delete` с `right: {class: acfa, level: CONF}`, как у камеры с `cam:FULL`. Новых отказов нет: правку сервер принимает, как раньше. Это проверка уровня до камеры: замок под камерой-домофоном теперь судится по `acfa`, а не по `cam:FULL` камеры.
2. `api/server.js`, `refsCleanup`: после снятия ссылок `x-ref` сервер зовёт хук профиля `vms.acs/1` `refsGone(gone, ctx)`. Ссылки настроек шаблона в схеме вида не описаны, поэтому общая очистка их не видит. Строка отката одна на объект.
3. `api/profiles.js`, хук `vms.acs/1`: проверки `cameras` и ссылок настроек в `beforeCreate` и `beforeSet`.

## Сверх запросов

- Набор `demo`: у «Эмулятора СКУД» шаблоны `tmpl.area` (зона) и `tmpl.areagroup` (группа зон); у шаблона двери `tmpl.door` — настройки «Считыватель входа» (`readerIn`) и «Считыватель выхода» (`readerOut`) со ссылкой на `tmpl.reader` под ближайшим контроллером (`under: acfa`). У «Двери серверной» обе ссылки заполнены, для этого добавлен «Считыватель выхода серверной». Камеры есть у двери, считывателя и зоны серверной.
- Набор `demo`: системы СКУД «MQTT-брокер здания», «OPC DA сервер АСУ ТП», «Панель RISCO LightSYS», «Терминал FaceID проходной» — у каждой свои шаблоны и 2–3 объекта. Имена моделей и шаблонов — учебные.
- Поле `name` у строки настройки шаблона — подпись настройки. Без него консоль подписывает настройку ключом, как раньше.
