# Этап 3: инструменты под набор файлов — план работ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Все инструменты понимают страницу как набор «HTML + свои `js/`, `css/`, `cards/`, `proto-NN/`» и по-прежнему работают на цельной странице (старые прототипы, `main` до разреза).

**Architecture:** Один общий модуль `tools/page_set.py` разбирает страницу на источники. Остальные инструменты берут текст и имена только через него. Новые проверки (метки `?v=`, повтор имён, список прототипа, независимость карточек) сводятся в `tools/check_set.py`, который зовёт `check_ui.py` до сценариев.

**Tech Stack:** Python 3 (стандартная библиотека), `tools/outline.py`, `tools/split.py` (этап 2). Тесты — скрипты `tools/check_*.py` в стиле `tools/check_outline.py`.

**Spec:** `docs/split-plan.md`, разделы 5, 7, 8, 9.

## Global Constraints

- Цельная страница (один встроенный `<script>`) работает во всех инструментах как сейчас: вывод и коды выхода прежние.
- Код страницы — локальные `<script src>` и `<link rel="stylesheet" href>` с путём в `js/`, `css/`, `cards/` или `proto-<число>/`. `api/`, `assets/`, `tests/` — общие файлы, не код страницы.
- Метка — `?v=<8 знаков sha256 содержимого файла>`, только в `index.html`; у прототипов меток нет и они не проверяются.
- Правка `index.html`, которая меняет только `?v=…`, — не правка ядра для замка.
- Замок ядра — `index.html`, `js/`, `css/`; у каждого `cards/<имя>.js` свой замок.
- Не менять `index.html` и `index_*.html` в рабочем каталоге ветки; прогоны на разрезанной странице — в копии репозитория во временном каталоге (`git worktree add` или `cp -r` во `/tmp/claude-1000/s/182852382536/scratchpad/…`), потом удалить.
- Сообщения инструментов — по-русски, в стиле существующих.
- Не запускать параллельно сценарии с браузером: мало памяти.

## Review Focus

- Цельная страница: каждый изменённый инструмент на `index.html` из `main` даёт тот же итог, что до правки (тест в каждой задаче: прогон на цельной странице).
- Прототип нового вида без меток: `check_set` не требует меток (тест в задаче 3).
- Метка с устаревшим хешем после правки файла — отказ с подсказкой `python3 tools/stamp.py` (тест в задаче 3).
- Пустой набор кода у разрезанной страницы (теги есть, файлов нет) — отказ, а не тихий проход (тест в задаче 1).
- Хук замка: правка `js/x.js` через shell-команду замок видит (тест в задаче 6).

---

### Task 1: tools/page_set.py — страница как набор

**Files:** Create `tools/page_set.py`, `tools/check_page_set.py`.

**Interfaces — Produces:**
- `code_tags(html: str) -> list[tuple[str, str]]` — `(kind, path)` по порядку, `kind` ∈ `"js"`, `"css"`; путь без `?v=`; только код страницы (Global Constraints).
- `sources(page: str) -> list[tuple[str, str]]` — `(путь от корня, текст)`: сначала HTML страницы, затем файлы кода по порядку. Файл из тега не найден — `PageSetError`.
- `is_split(page: str) -> bool` — у страницы есть теги кода.
- `page_text(page: str) -> str` — склейка `sources` через `\n` (для поиска по тексту).
- `top_names(path: str, text: str) -> list[tuple[str, str, int]]` — `(имя, вид, строка)` верхнего уровня (`function`, `const`, `let`, `var`, `class`) через `outline.Map`.
- `class PageSetError(Exception)`.

- [ ] **Step 1:** тесты: синтетический набор во временном каталоге (HTML с `js/a.js?v=…`, `css/b.css`, `api/x.js`, `assets/y.js`) → `code_tags` = `[("css","css/b.css"),("js","js/a.js")]` в порядке тегов; `sources` начинается с HTML; тега на несуществующий файл → `PageSetError`; `index.html` ветки → `is_split` ложно, `sources` = только HTML; `top_names` на `function f(){}\nconst A=1,B=2;\nlet c;` даёт `f`, `A`, `c` с видами и строками.
- [ ] **Step 2:** `python3 tools/check_page_set.py` — падает.
- [ ] **Step 3:** реализовать.
- [ ] **Step 4:** `python3 tools/check_page_set.py` — всё «ok».
- [ ] **Step 5:** коммит `Тесты: tools/page_set.py — страница как набор: HTML и её js/, css/, cards/, proto-NN/ по порядку тегов; tools/check_page_set.py`

### Task 2: карта кода по набору: outline.py и check_outline.py

**Files:** Modify `tools/outline.py`, `tools/check_outline.py`.

**Interfaces — Consumes:** `page_set.sources`, `page_set.is_split`. **Produces:** вывод `outline.py` на разрезанной странице ссылается на места как `js/x.js:N` (диапазон — `js/x.js:N-M`); `--check` проверяет опоры (`MUST_DEFINE`, `const ui={…}` в `paint()`, вкладки, `MIN_SECTIONS`) по всему набору.

- [ ] **Step 1:** тесты в `check_outline.py`: копия репозитория во временном каталоге, `tools/split.py index.html --out <копия>` поверх её корня; на копии `outline.py --check` — код 0; `outline.py -d paint` даёт `js/…:N-M`, и строки `N-M` этого файла начинаются с `function paint`; порча в файле, где лежит `paint()`, — `--check` код 1; на цельном `index.html` ветки прежние тесты проходят без изменений. Убрать из `PROTOS` удалённые прототипы 33, 35, 37.
- [ ] **Step 2:** `python3 tools/check_outline.py` — новые проверки падают.
- [ ] **Step 3:** реализовать. Эвристику обёртки `(() => {` включать только для путей `api/`.
- [ ] **Step 4:** `python3 tools/check_outline.py` — всё «ok».
- [ ] **Step 5:** коммит `Тесты: outline.py — карта кода по набору файлов страницы (js/x.js:строка), опоры --check по всему набору; check_outline.py на разрезанной копии`

### Task 3: метки и проверка набора: stamp.py, check_set.py, вызов из check_ui.py

**Files:** Create `tools/stamp.py`, `tools/check_set.py`, `tools/check_check_set.py`; Modify `tools/check_ui.py` (`outline_check` → `set_check`, зовёт `check_set.main`).

**Interfaces — Consumes:** Task 1, Task 2. **Produces:**
- `stamp.py [СТРАНИЦА]` пишет метки (по умолчанию `index.html`), `--check` — код 1 и список устаревших; прототип — ничего не делает и пишет почему.
- `check_set.main(page: str) -> int` — отказы: устаревшая метка (только `index.html`); повтор имени `const`/`let`/`class` между файлами набора; повтор `function` между файлами (у классических скриптов молча побеждает последний); у прототипа нового вида список тегов ≠ список `index.html` с заменами на `proto-NN/…` (подсказка `python3 tools/proto.py sync NN`); `outline.py --check` по набору (на `index.html` отказ, на прототипе предупреждение — как сейчас). На разрезанном `index.html` — ещё проверка набора из `tools/check_split.py` (склейка `--join` и разрез обратно дают те же байты): без неё перенос старых прототипов сломается незаметно.

- [ ] **Step 1:** тесты `check_check_set.py` на синтетических наборах: свежие метки → 0; правка файла без `stamp.py` → 1 и подсказка; `const A` в двух файлах → 1 с именами файлов; прототип без меток → 0; прототип без тега, который есть в `index.html` → 1; цельная страница → 0.
- [ ] **Step 2:** падают.
- [ ] **Step 3:** реализовать; `check_ui.py` зовёт `check_set.main(PAGE)` там, где сейчас `outline_check`.
- [ ] **Step 4:** тесты «ok»; `python3 tools/check_ui.py tests/ui-start.js` на цельном `index.html` — как до правки.
- [ ] **Step 5:** коммит `Тесты: stamp.py — метки ?v= в index.html; check_set.py — свежие метки, повтор имён между файлами, список тегов прототипа, опоры карты; check_ui.py зовёт check_set`

### Task 4: проверки по тексту страницы: check_api.py, compare_screens.py, extract_fixture.py

**Files:** Modify `tools/check_api.py` (`check_prototype`), `tools/compare_screens.py`, `tools/extract_fixture.py`.

- [ ] **Step 1:** тест: в копии с разрезанной страницей константа-данные (`DATA_CONSTANTS`) добавлена в `js/…` → `check_prototype` находит её (раньше — тихий проход); на цельной странице итог прежний. Для `compare_screens.py --against <коммит>:index.html` — страница коммита и её файлы разворачиваются из `git archive` во временный каталог, `<base>` указывает туда (проверить на коммите `2de4df5` против разрезанной копии: старая страница грузит свой код, а не текущий `js/`).
- [ ] **Step 2–4:** падает → реализовать через `page_set.page_text` → проходит.
- [ ] **Step 5:** коммит `Тесты: check_api.py, compare_screens.py, extract_fixture.py — текст страницы с её файлами; страница из истории — со своими файлами из git archive`

### Task 5: сборка для w2c по набору: build_webui.py

**Files:** Modify `tools/build_webui.py`.

**Interfaces:** результат сборки прежний: `app.js` (код страницы по порядку тегов; у цельной — встроенный скрипт) и `app.css` (CSS страницы + `assets/one-psim/bridge.css`), метки `?v=` в собранной странице как сейчас. `check_refs` знает `js`, `css`, `cards`.

- [ ] **Step 1:** тест (в `check_webui.py` или отдельной проверкой без браузера): сборка на цельном `index.html` даёт те же `app.js`/`app.css`, что до правки (сравнить с выводом коммита `b492269`); сборка на разрезанной копии проходит `check_page`/`check_refs`, и `app.js` равен склейке `js/*.js` по порядку тегов.
- [ ] **Step 2–4:** падает → реализовать → проходит; `python3 tools/check_webui.py` на цельной странице — как до правки.
- [ ] **Step 5:** коммит `Тесты: build_webui.py — сборка для w2c из набора файлов страницы (app.js, app.css те же по виду)`

### Task 6: замок по файлам: index_lock.py, хук, напоминание о скилле

**Files:** Modify `tools/index_lock.py`, `.claude/hooks/index_lock.py`, `.claude/hooks/skill_reminder.py`.

**Interfaces:** замок ядра (`index.html`, `js/`, `css/`) — прежний файл замка; замок карточки — отдельный файл на `cards/<имя>.js` рядом. `python3 tools/index_lock.py take <что> [--card cards/x.js]`, `release [--card …]`, `status` показывает все. Правка `index.html` только в `?v=` замка ядра не требует. Напоминание `gaps-proto` срабатывает и на `proto-<число>/`.

- [ ] **Step 1:** тесты в `index_lock.py selftest` (и тестах хука, если они есть — найти): правка `js/x.js` без push видна как правка ядра; две сессии берут замки разных карточек — обе успешны; вторая сессия на ту же карточку — отказ; правка только метки в `index.html` проходит без замка ядра; shell-команда `sed -i … js/x.js` хук видит; `api/x.js`, `tests/x.js`, `assets/x.js` — не код страницы.
- [ ] **Step 2–4:** падает → реализовать → `python3 tools/index_lock.py selftest` проходит.
- [ ] **Step 5:** коммит `Правила: замок index.html по набору — ядро (index.html, js/, css/) и отдельный замок каждой карточки cards/; правка только меток ?v= — не правка ядра; напоминание о скилле и для proto-NN/`

### Task 7: проверка независимости карточек: check_cards.py

**Files:** Create `tools/check_cards.py`, `tools/check_check_cards.py`, `tools/cards_api.json` (`{"shared": []}`), `tools/cards.allow.json` (`{"links": []}`); Modify `tools/check_set.py` (зовёт `check_cards.main`).

**Interfaces:** `check_cards.main(page: str) -> int`. Правила (`docs/split-plan.md`, раздел 5): 1 — карточка не ссылается на имена другой карточки; 2 — ядро не ссылается на имена карточек (кроме вызова `cardRegister` в карточке); 3 — карточка берёт из ядра только имена из `cards_api.json` `shared`; 5 — имя верхнего уровня карточки не повторяет имя ядра или другой карточки. Ссылка — слово кода (лексер `outline.scan` пропускает строки и комментарии), равное имени верхнего уровня. Сцепка из `cards.allow.json` (`{"from": файл, "to": имя}`) — не отказ; исчезнувшая сцепка из списка — отказ «убери строку». Нет `cards/` — «карточек нет», код 0. Правило 4 (страница без карточки) — сценарий в браузере; он появится с первой карточкой, когда будет `cardRegister` (решение: этап 3 строит статическую часть).

- [ ] **Step 1:** тесты на синтетических наборах — по одному на правило, плюс сцепка в списке → 0, лишняя строка списка → 1, без `cards/` → 0.
- [ ] **Step 2–4:** падают → реализовать → «ok».
- [ ] **Step 5:** коммит `Тесты: check_cards.py — независимость карточек cards/: нет ссылок между карточками и из ядра, из ядра — только общее (cards_api.json), имена не повторяются; список-исключение cards.allow.json только сокращается`

### Task 8: прототипы нового вида: proto.py

**Files:** Create `tools/proto.py`, `tools/check_proto.py`.

**Interfaces:** `proto.py new NN тема [ФАЙЛ…]` — `index_NN_<тема>.html` из `index.html` без меток, теги перечисленных файлов указывают на `proto-NN/<путь>`, файлы скопированы; без файлов — копия набора целиком. `proto.py sync NN` — добавляет в страницу прототипа теги, которые появились в `index.html`. `proto.py promote-diff NN БАЗА` — печатает diff каждого файла `proto-NN/x` от коммита копии с путём `x` (для `git apply --3way`). Функция `expected_tags(proto_html, main_html)` нужна `check_set` (задача 3 зовёт её, когда она есть).

- [ ] **Step 1:** тесты во временной копии репозитория с разрезанной страницей: `new 999 test js/journal.js` → страница и `proto-999/js/journal.js`, `check_set.main` → 0; добавить тег в `index.html` → `check_set` 1 → `sync 999` → 0; правка `proto-999/js/journal.js` → `promote-diff` даёт патч на `js/journal.js`, `git apply --check` проходит.
- [ ] **Step 2–4:** падают → реализовать → «ok».
- [ ] **Step 5:** коммит `Тесты: proto.py — прототип нового вида: страница и proto-NN/ с копиями только меняемых файлов, sync, promote-diff по файлам`

### Task 9: правила и скиллы под набор файлов

**Files:** Modify `CLAUDE.md`, `.claude/skills/proto-promote/SKILL.md`, `.claude/skills/gaps-area/SKILL.md`, `.claude/skills/api-contract/SKILL.md`, `.claude/skills/vms-requests/SKILL.md`, `api/TESTS.md`, `docs/axxon-one-gaps.md`, `docs/design-rules.md`.

Содержание — `docs/split-plan.md`, разделы 7–9: основной макет = `index.html` + `js/`, `css/`, `cards/`; где класть новый код (раздел ядра → его файл, код карточки → `cards/`); прототип нового вида (`proto.py new`), старые цельные прототипы и их перенос через `split.py --join`; замки ядра и карточек; `stamp.py` перед коммитом; карта кода `js/x.js:строка`; ссылки отчёта о пробелах `js/x.js:функция:строка`, старые — по своему коммиту. Тексты — по `docs/design-rules.md` (ASD-STE100), коммиты — по разделу «Коммиты» `CLAUDE.md`.

- [ ] **Step 1:** правки текстов.
- [ ] **Step 2:** `grep -rn "index.html" CLAUDE.md .claude/skills api/TESTS.md docs/axxon-one-gaps.md` — каждое место, где речь о коде макета, называет набор или осталось верным для цельной страницы; список мест — в отчёт.
- [ ] **Step 3:** коммит `Правила: основной макет — набор файлов (index.html, js/, css/, cards/): где класть код, прототипы proto-NN/, перенос старых прототипов через split.py --join, замки ядра и карточек, метки stamp.py, карта кода js/x.js:строка`
