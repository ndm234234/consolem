<!-- Собрано tools/build_api.py из api/profiles/core.task.json — руками не править -->
# `core.task/1` — Задача

Версия 1.0 · ведёт: владелец контракта · смотрят правку: w2c, ngp

Использует: —

Виды эталонного набора: .

## Свойства

| Свойство | Тип | Смысл | С версии |
|---|---|---|---|
| `code` | string | Код вида задачи (agt.codegen), после создания не меняется (x-immutable). Имя для людей — Unit.name | 1.0 |
| `description` | string | Зачем задача | 1.0 |
| `scenarioId` | string \| null | id правила со start: work — сценарий задачи. Не x-ref: правило — не объект склада. Правила нет, запуск другой или сценарий уже у другой задачи — 422 VALIDATION_FAILED, params.reason: noRule, notWork, taken. null — сценария нет, работы задачи ждут | 1.0 |
| `paramsSchema` | object | Поля корневой работы (core.work/1 params): плоская JSON Schema объекта — properties с type string, integer, number, boolean или массив строк, enum, minimum, maximum, default, title, description; required. Нет поля — параметров нет | 1.0 |

## Состояние (`status.observed`)

Своих свойств нет.

## Изменения

| Версия | Что |
|---|---|
| 1.0 | Профиль механизма, контракт 0.85.0 (запросы w2c 131854Z и 201400Z). Вид задачи — шаблон: что за работа и какой сценарий её ведёт. Остальные поля вида (пределы, бюджет) — его свойства вне профиля |
