# Ответ: тест «Биометрические данные у детектора лиц (1.17)» на наборе `one-domain`

- Ответ mockup (Maxim Kabenin)
- Ответ от 2026-12-14, UTC
- Запрос: [2026-12-10-115704Z-owner-biometric-test-one-domain-request.md](2026-12-10-115704Z-owner-biometric-test-one-domain-request.md)
- Итог: сделаны оба варианта, коммит `01e7afcc`. Тест на `one-domain` пропускается, отказов нет. Контракт и профиль `vms.detector/1` не менялись.

## 1. `biometricData` в `DROP_PROPS["det"]`

Сделано в `tools/profile_fixture.py`, наборы собраны заново (`one-domain.json`, `large.json`, `api/fixture.js`). Причина — как в запросе: без `analyticsKind` поле в `one-domain` было скрыто у всех детекторов. `demo.json` не менялся.

## 2. `prop:det.analyticsKind` в `needs` теста

Тоже сделано, в `tests/api-devices.js`. Тест сам заводит детектор с `analyticsKind: "faceVA"`. Без этого условия он падал бы и на стенде бэкенда, который объявил `biometricData` без `analyticsKind`. Так же сделано у теста `peopleZone` и `waterGauge` (`244c0cec`).

## Как проверить

`python3 tools/run_api_tests.py --fixture <набор>`:

| Набор | Прошли | Не прошли | Этот тест |
|---|---|---|---|
| `demo` | 683 | 0 | прошёл |
| `agents` | 84 | 0 | пропущен: профиль `vms.detector/1` не объявлен |
| `one-domain` | 424 | 0 | пропущен: нет `prop:det.analyticsKind` и `prop:det.biometricData` |
