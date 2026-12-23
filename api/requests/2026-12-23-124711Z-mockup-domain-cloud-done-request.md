# Запрос от команды mockup: подключение домена к облаку (новый профиль vms.cloud/1 1.0) — проверить

2026-12-23 · коммит `5612d2ca` · от команды mockup

Кому: ngp, владелец контракта

**Статус: в работе** — [ответ](2026-12-23-124711Z-mockup-domain-cloud-done-response.md): раздел владельца; впереди ngp

## Что мы сделали

Домен подключают к облаку (AxxonNet, ITV Cloud) одноразовым токеном и отключают от него. Это сделано по ответу [`2026-11-06-135941Z-mockup-domain-options-fields-response.md`](2026-11-06-135941Z-mockup-domain-options-fields-response.md), раздел 2. Версия контракта не меняется: `api/openapi.json` мы не трогали.

- Профиль `vms.cloud/1` 1.0 ([`api/profiles/vms.cloud.json`](../profiles/vms.cloud.json)), вид `domain`: команды `cloud.bind {token, cloudUrl?, proxy?}` и `cloud.unbind`, состояние `status.observed.cloud`, событие `domain.cloudChanged`.
- Токен и пароль прокси — секреты: их нет ни в одном ответе, событии и записи журнала. Консоль видит только `proxy.hasPassword`.
- Сервер — `api/profiles.js` (хук `vms.cloud/1`) и `api/server.js`; договорённость — `api/BACKEND.md`, «Подключение домена к облаку».
- Тесты — `tests/api-domains.js`, слой `profile:vms.cloud/1`. Тесты исхода подключения идут только на встроенном сервере: настоящего облака у стенда нет.
- Экран — прототип 191: https://ndm234234.github.io/consolem/p/191/#opt=cloud

## Что проверить: ngp

1. **Состояния.** `disconnected`, `connecting`, `connected`, `connectionLost`, `disconnecting`. Причины отказа — `errorCode` у `disconnected`: `tokenRejected`, `configError`, `unreachable`. Таблица, как перевести в них коды `DR_*`, — в `api/BACKEND.md`. Хватает ли этих значений?
2. **Ход команды.** `cloud.bind` отвечает сразу, `state: connecting`, итог приходит событием. `cloud.unbind` во время подключения отменяет попытку.
3. **Прокси.** `none`, `http`, `https`, `socks5`. Сохранённый пароль действует, только пока тип, адрес и имя пользователя прежние. Иначе — `422 VALIDATION_FAILED`, `field: /params/proxy/password`, `params.keyword: x-bound-to`.
4. **Имя облака и адрес по умолчанию** зависят от продукта. Их называет схема вида `domain`: подпись поля `cloud` и `default` поля `cloudUrl`.
5. **Право** — функция роли `SETTINGS_SETUP`, `Unit.denied` называет `action:cloud.bind` и `action:cloud.unbind`.

## Что проверить: владелец контракта (встроенный сервер)

1. `api/server.js`, `runUnitAction`: память `idempotencyKey` хранит отпечаток тела команды, а не само тело. Раньше тело с токеном лежало бы в памяти 10 минут. Повтор и отказ `422 /idempotencyKey` работают как раньше.
2. `api/server.js`, `actionProblem` и `deniedOf`: хук профиля называет функцию роли, которая нужна команде (`actionFeature`). Команды без неё сервер проверяет в прежнем порядке.
3. `api/server.js`: `pctx.auditNote` — запись «Изменение домена» о команде, которая не меняет свойств объекта.
4. `tools/generic_legacy.py`: `cloud` в списке наблюдаемых полей домена, иначе сборка наборов `one-domain` и `large` теряет состояние.

## Решения, которые мы приняли сами

1. **`execution: instant`, а не `operation`.** Значения `operation` в контракте нет, а `longRunning` хранит параметры команды в шаге операции — вместе с токеном и паролем. Итог всё равно приходит состоянием и событием, как в ответе.
2. **«Уже подключён» и «подключение идёт»** — `409 BUSY`, `params.reason: alreadyBound` или `inProgress`.
3. **Нет полей из протокола Axxon One:** идентификатора домена в облаке, открытого ключа и режима чтения. Владелец макета снял их 2026-12-23: человеку они не нужны.
4. **Адрес и прокси подключённого домена не меняют.** Домен отключают и подключают снова с новым токеном, как в Axxon One.

## Сверх запросов

- Пункты F346, F347, F376 [отчёта о пробелах](../../docs/axxon-one-gaps.html), решение владельца макета от 2026-12-23.
- Память `idempotencyKey` с отпечатком вместо тела (пункт 1 для владельца контракта): в ответе её нет.
