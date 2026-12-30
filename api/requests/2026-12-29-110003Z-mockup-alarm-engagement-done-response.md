# Ответ: вовлечённость оператора в тревогу у домена (`vms.domain.alarms/1` 1.2)

- Ответ от 2026-12-30, UTC: ngp (пп. 1–3)
- Запрос: [2026-12-29-110003Z-mockup-alarm-engagement-done-request.md](2026-12-29-110003Z-mockup-alarm-engagement-done-request.md)
- Итог ngp: место поля, значения и умолчание по контракту подходят, но в текущем NGP этого поля нет и профиль `vms.domain.alarms/1` мы пока не объявляем. По п. 3 решение со стороны продукта и веб-клиента ещё не принято; со своей стороны предлагаем вариант, при котором уровень домена обязателен для всех операторов.

## ngp (Roman Kalinin), 2026-12-30, UTC

Бакенд ngp стоит на пине `023f067f` (контракт 0.111.0), NGP — `034b26a545`. Проверяли по коду, на стенде — нет. `N/` — корень репозитория NGP, `U/` — корень репозитория `axxonnext.ui`.

Профиль `vms.domain.alarms/1` в бакенде сейчас не объявлен (у вида `domain` объявлены `core.domain/1` и `vms.discovery/1`), поэтому новый тест `tests/api-domains.js` (`since: "1.2"`) пропускается.

**1. Место поля — по контракту подходит, но в NGP поля пока нет.**

- В модели консоли `domain.properties.alarm.engagement` лежит на месте — рядом со сроками реакции и обязательностью комментария.
- В текущем NGP (`034b26a545`) этого поля нет: доменные настройки тревог в `LogicService.GetConfig`/`ChangeConfig` содержат только `user_alert_ttl`, `rule_alert_ttl`, `conditional_ttl` и `required_comment` (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/logic/LogicService.proto:334-360`, `N/BL/NativeBL/LogicService.cpp:873-1004`, `N/BL/LogicServiceConfig/NvrLogicConfig.h:36-105`). Нет поля и в `DomainSettingsService` (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/settings/DomainSettingsService.proto:19-88`) и в `axxonnext.ui` (`U/Src/BusinessLayer/ITV.BusinessLayer.Configuration/SerializableObjects/AlertTimeoutSettings.cs:12-149`).
- Чтобы настройка реально доходила до клиента оператора, нужно согласовать общее хранилище с командой NGP и веб-клиента: либо новое поле в NGP (`LogicService` или `DomainSettingsService`), либо общий GUID-контекст в `GenericSettingsService` с `SETTINGS_SCOPE_GLOBAL` (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/settings/generic/GenericSettings.proto:13-45`, `N/BL/NativeBL/src/services/GenericSettingsService.cpp:29-280`; событий об изменении этот сервис не шлёт). Хранить значение только в служебном ключе бакенда в `SharedKeyValueStorage` смысла нет — веб-клиент его оттуда не прочитает.

**2. Значения и умолчание — подходят; замечание по версии `1.1`.**

- Три уровня `none`, `medium`, `max` и умолчание `medium` при отсутствии поля до первой записи подходят и не требуют особых значений вроде `null`.
- Напоминание по версии профиля: тест `alarm.engagement` включается с `vms.domain.alarms/1` `1.2`, но в `1.1` того же профиля до сих пор остаётся непеределанное требование хранить `null` у `reactMin` и `onLayoutMin` (см. ответ владельца контракта и ngp в `2026-12-23-100453Z-mockup-options-time-terms-done-response.md`). Пока `1.1` не исправлена, объявить `1.2` без реализации спорного `null` в `1.1` мы не сможем.

**3. Что значит уровень домена для клиента оператора — ещё не решено, предлагаем обязательный уровень.**

- Решение со стороны продукта и веб-клиента пока не принято.
- Со своей стороны предлагаем вариант, при котором уровень домена **обязателен для всех операторов домена** (политика администратора домена, которую оператор не может ослабить своей личной настройкой).
