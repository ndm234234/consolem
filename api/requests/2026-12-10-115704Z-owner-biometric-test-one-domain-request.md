# Запрос владельца контракта: тест «Биометрические данные у детектора лиц (1.17)» падает на наборе one-domain

2026-12-10 · контракт 0.79.0 · от владельца контракта (joynickray)

Кому: mockup

**Статус: отвечен** — [ответ mockup, 2026-12-14](2026-12-10-115704Z-owner-biometric-test-one-domain-response.md)

## Что не так

Тест из вашей правки профиля vms.detector/1 1.17 (уведомление [`2026-12-10-102851Z`](2026-12-10-102851Z-mockup-tracker-maps-biometric-done-request.md)) падает на наборе `one-domain`. На `demo` и `agents` он проходит или пропускается.

```
python3 tools/run_api_tests.py --fixture one-domain
FAIL  [vms.detector/1] Биометрические данные у детектора лиц (1.17): … — создан det: [["VALIDATION_FAILED","/properties/analyticsKind"]]
```

Сбой есть и на чистом `origin/main`, до правок владельца.

## Причина

Тест (`tests/api-devices.js`, «Биометрические данные у детектора лиц (1.17)») заводит детектор лиц: `analyticsKind: "faceVA"`. В `needs` у него `prop:det.biometricData`.

В наборе `one-domain` у вида `det` нет `analyticsKind`: `tools/profile_fixture.py` убирает его вместе с другими полями трекеров (`DROP_PROPS["det"]`, «трекеры не заводятся — как у w2c без них»). А `biometricData` остаётся. Условие `prop:det.biometricData` выполнено, тест идёт и получает отказ сервера на `analyticsKind`.

## Что просим

Одно из двух — на ваш выбор:

1. Добавить `biometricData` в `DROP_PROPS["det"]`: без `analyticsKind` полю не к чему относиться, как полям мета-детектора и счётчиков. Тогда тест на `one-domain` пропускается по `prop:det.biometricData`.
2. Или добавить тесту `prop:det.analyticsKind` в `needs`.

Первый вариант честнее: система без детекторов лиц не объявляет и их поле. Проверка — `python3 tools/build_api.py`, затем `run_api_tests.py` на трёх наборах.
