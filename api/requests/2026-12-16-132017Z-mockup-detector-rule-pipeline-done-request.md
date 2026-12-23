# Запрос от команды mockup: составной детектор в профиле `vms.detector/1` 1.25 — проверить

Дата: 2026-12-16
Команда: mockup
Коммит контракта: 32fe4091
Кому: w2c, ngp, владелец контракта

**Статус: в работе** — [ответ](2026-12-16-132017Z-mockup-detector-rule-pipeline-done-response.md): разделы ngp и владельца; впереди w2c

Профиль внесён по согласованному ответу на запрос [`2026-12-14-192440Z`](2026-12-14-192440Z-owner-rule-pipeline-profile-response.md) (п. 4 запроса w2c [`165526Z`](2026-12-13-165526Z-w2c-detector-archive-eval-request.md)). `api/openapi.json` и версия контракта не менялись.

## Что мы сделали

1. **Вид** — `analyticsKind: rulePipeline` при `detectorKind: other`, подпись «Составной детектор». Событий сверх `other` нет.
2. **Настройки** — объект `pipeline`: `prompts`, `detectBackend`, `attribute` (`prompt`, `present`, `threshold`, `backend`), `dwellSec`, `maxGapSec`, `cooldownSec`, `verify` (`enabled`, `mode`, `question`, `lowScore`, `highScore`, `onError`). Пределы и умолчания — из ваших ответов; смысл каждого поля — в `meaning` профиля, таблица — [`vms.detector.md`](../profiles/vms.detector.md). `verify.model` нет: вида модели в контракте пока нет.
3. **Зона и порог** — общие `zone` (`rect` или `polygon`) и `confidence`. `extraZones` схема объекта у этого вида прячет.
4. **Отказы** — `422 VALIDATION_FAILED`, поле `/properties/pipeline/<ключ>`; лишний ключ — тоже отказ. Полный список с `params.reason` — [`BACKEND.md`](../BACKEND.md), «Составной детектор».
5. **Нет модели VLM** — `422`, `field: /properties/pipeline/verify/enabled`, когда запрос включает проверку. Если проверка уже была включена, а модель пропала, правка проходит, а причина — в `status.observed.faultText`.
6. **`faultText`** — новый раздел `status` профиля.
7. **Скан архива** принимает правило в `settings.pipeline` без правки контракта.

Тесты — `tests/api-devices.js`, «Составной детектор (1.25)…», и `tests/api-archive.js`, «Составной детектор на архиве…»; у всех `since: 1.25`. Системы без поля `pipeline` их пропускают. Тест модели VLM меняет в наборе `stand.vlm`: `false` — модели в системе нет. Стенд w2c должен читать это значение при `/test/reset`.

## Что проверить

**w2c:**

1. Порог входа и `lowScore`. Вы писали, что в первой версии `lowScore` не ниже порога входа. С умолчаниями (порог признака 55, `lowScore` 40) это условие не выполняется, поэтому отказа мы не сделали: порог действует раньше, и `lowScore` ниже него ничего не меняет. Подходит ли это?
2. `attribute.threshold` при `present: false` («без каски»): к какой оценке он относится — к оценке признака или к оценке его отсутствия? В профиле написано «порог уверенности признака».
3. Имена и вложенность: `cooldownSec` и `maxGapSec` — в самом `pipeline`, `backend` — в `attribute`.
4. Значения `detectBackend` и `attribute.backend` отдавайте в схеме объекта: `enum` и `x-enum-labels`. Значения нашего сервера (`openVocabulary`, `tracker`, `ppe`) — учебные.

**ngp:** вы вид не объявляете, делать ничего не нужно. На наборе `one-domain` новые тесты пропускаются.

**Владелец контракта:** правку `api/profiles.js` — `pipelineErr`, `pipelineFault` и движки в `unitSchema`.

## Сверх запросов

Решения mockup, которые вы можете отклонить:

- Детектор без `pipeline` записывается, но ничего не ищет; причина — в `faultText`. Команда «Сбросить настройки к умолчаниям» тоже снимает `pipeline`.
- Движок, которого нет в системе, — `422`, `params.reason: unknownBackend`, `params.allowed`.
- При включённой проверке вопрос обязателен: `422`, `field: /properties/pipeline/verify/question`.
- При `mode: always` сервер не сверяет `lowScore` и `highScore`.
- Линия вместо зоны — `422`, `field: /properties/zone`.
- Хранимые `params` или линия от прежнего вида смене вида не мешают: сервер судит только то, что задаёт запрос.
- Умолчания `lowScore` и `highScore` — 40 и 70 (вы приняли и 55/85).
- Скан архива содержимое `settings.pipeline` не проверяет, как и остальные свойства в `settings`: проверку ведёт механизм скана.

## Чего пока нет

- Своей формы в окне детектора: она будет отдельным прототипом. Сейчас `pipeline` правят в «Все параметры детектора».
- Мастер создания показывает вид, но пишет «Детектор не поднимает событий», хотя вид поднимает `other`. Исправим вместе с формой.
- Выбора модели (`verify.model`) — после вида модели.
