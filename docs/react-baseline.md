# Эталон старой консоли перед переводом на React

Шаг 0.7 [плана](react-plan.md). Снято 2026-12-08 на `main` 6e445395 (контракт 0.69.0): Linux, Node 22.22.1, 22 ГБ памяти. Здесь записано, что падало **до** перевода. Ничего из этого не чинили.

## Прошли

| Проверка | Время |
|---|---|
| `check_perf.py` — скорость на `large`, все пределы | 452 с |
| `check_ui.py --jobs 2` — все сценарии | 263 с |
| `run_api_tests.py` | 30 с |
| `check_api.py`, `check_live.py`, `check_loopback.py` | 91 с |
| проверки инструментов, кроме `check_test_layers.py` | 3 мин |

## Не прошли

| Проверка | Что не так |
|---|---|
| `check_ui.py --selftest` | 4 647 из 4 656. С пределом памяти Chrome по умолчанию (4 ГБ) не доходит до конца; с `CONSOLEM_CHROME_MEM=8G` доходит |
| `check_webui.py` | 4 490 из 4 509, с `--without-learn` — 4 239 из 4 258; сбои те же. Нарушений CSP нет. Пример: `CONSOLEM_FIXTURE is not defined` в `ui-katalog-modeley.js` |
| `check_ui.py --jobs 2 --latency 300` | не проходят проверки динамика сервера, адресов `rtsps://`, надписей на кадре и микрофона новой камеры |
| `check_scale.py`, набор `large` | исключение `domains is not defined` |
| `check_scale.py --fixture xl` | то же исключение; ответ при старте 2,0 МБ при пределе 1 МБ |
| `check_perf.py --quick --fixture xl` | 8 шагов вне пределов: старт 3,9 с при пределе 2 с, «Отметить всё» 2,1 с при 0,3 с и другие. Во время прогона на машине шла и другая работа: числа завышены |
| `run_api_tests.py --fixture one-domain --clock real` | 3 из 391: «Диски сервера: freeBytes…», «Команда `ptz.test` (A12)…», «Поток: `stream.hello` первым…». Первые два известны: запрос [184500Z](../api/requests/2026-12-07-184500Z-owner-mechanism-tests-any-kind-request.md), п. 3 |
| `check_stand.py` | те же первые два теста; самопроверка не отчиталась за 900 с (`ui-pulty.js`, `ui-chastichnaya-sistema.js`) |
| `check_test_layers.py` | образец раскладки `api-units`; итог полного прогона `one-domain` |
| `profile_coverage.py --check` | ошибка в самом скрипте: `'list' object has no attribute 'startswith'` |
| `check_api.py --lint` | на машине нет `npx` |

## Прототипы

`index_138_en-only.html` (удалён 2026-12-15) не загружается: в его копии `js/boot.js` нет `afterPress`, который берут общие файлы.
