<!-- Собрано tools/build_api.py из api/profiles/core.work.json — руками не править -->
# `core.work/1` — Работа

Версия 1.0 · ведёт: владелец контракта · смотрят правку: w2c, ngp

Использует: `core.task/1` с 1.0, `core.step/1` с 1.0

Виды эталонного набора: .

## Свойства

| Свойство | Тип | Смысл | С версии |
|---|---|---|---|
| `kind` | string — uid (`core.task/1`, `core.step/1`) | uid задачи (у корневой) или шага (у дочерней), после создания не меняется | 1.0 |
| `params` | object | Параметры по paramsSchema задачи или шага | 1.0 |

## Состояние (`status.observed`)

| Свойство | Тип | Смысл | С версии |
|---|---|---|---|
| `state` | string: `queued`, `running`, `done`, `cancelled` | queued — ждёт (у задачи нет сценария, он выключен или «Только журнал»), running — идёт, done — закончена, исход в outcome, cancelled — отменена | 1.0 |
| `outcome` | string \| null: `ok`, `rejected`, `stagnation`, `failed`, `null` | Исход законченной работы. У корневой — ok или failed: по итогу сценария | 1.0 |
| `reason` | object \| null | Причина кодом {code, params} (RuleMessage): work.timeout, work.cancelled, work.scenario (params.fireId) | 1.0 |

## Изменения

| Версия | Что |
|---|---|
| 1.0 | Профиль механизма, контракт 0.85.0 (запрос w2c 131854Z). Живая работа: корневая (parentId: null) — задача, дочерняя (parentId — корневая) — шаг сценария. Корневую создаёт POST /units или сама система, дочернюю — только сервер (runWork). Отменить — команда cancel вида: у корневой снимает активный шаг и запуск (RuleFire.result: cancelled), у дочерней — исход failed. В раскладках дерева работам место none |
