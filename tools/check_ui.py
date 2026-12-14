#!/usr/bin/env python3
"""Сценарии интерфейса прототипа API: действия пользователя → запросы API → то, что видно на экране.

Каждый сценарий tests/ui-*.js выполняется на свежей странице index.html в headless
Chrome: страница загружает данные со встроенного сервера, сценарий жмёт кнопки и вызывает те же
функции, что и клики, и сверяет кэш интерфейса, разметку и ответы сервера. Виртуальное время:
отсчёты удаления и шаги операций идут без ожидания.

Запуск из корня репозитория:
  python3 tools/check_ui.py                       все сценарии
  python3 tools/check_ui.py --latency 300         с задержкой ответа, как по медленной сети
  python3 tools/check_ui.py --jobs 1              по одному (по умолчанию --jobs auto)
  python3 tools/check_ui.py --jobs 2              два сценария сразу (каждый — свой Chrome, около 2 ГБ памяти); вывод — в прежнем порядке
  python3 tools/check_ui.py --jobs auto           (по умолчанию) сколько сценариев сразу — по свободной памяти и ядрам машины (jobs_auto);
                                                  долгие — первыми, память каждому — по замеру прошлых запусков (COST_FILE)
  python3 tools/check_ui.py tests/ui-domains.js   один сценарий
  python3 tools/check_ui.py --selftest            самопроверка прототипа (?selftest): те же сценарии изнутри страницы
  python3 tools/check_ui.py --page FILE.html      другой файл (прототип, скопированный с index.html)
  python3 tools/check_ui.py --tests DIR           сценарии и помощники из другой папки (по умолчанию tests)
Сценарий с меткой «// check_ui: частей N» идёт N прогонами: прогон i видит window.UI_PART = [i, N] и проверяет
свою долю (tests/ui-jump.js). Без метки и в самопроверке (?selftest) UI_PART нет — сценарий идёт целиком.
Перед сценариями — проверка набора файлов (`tools/check_set.py`): метки ?v=, повтор имён, теги прототипа, опоры карты кода (на index.html их потеря — отказ).
Код выхода 1, если хоть одна проверка не прошла.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

import check_set
import cli_paths
import headless
import page_set

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Chrome — в часовом поясе системы: в нём сервер считает расписания и время, в нём же макет на константах
TZ = "Europe/Moscow"
PAGE = cli_paths.opt("page", "index.html")
TESTS = cli_paths.opt("tests", "tests")
cli_paths.opt("api", "api")  # страница сама подключает свой API; параметр принят, чтобы одна строка параметров шла во все инструменты

# Помощники сценариев — те же, что у самопроверки прототипа (?selftest)
# Сценарий идёт на копии страницы во временной папке: имя файла страницы сценарий узнаёт из UI_PAGE_FILE (tests/ui-learn.js)
HELPERS = '<script>window.UI_PAGE_FILE = %s;</script><script src="%s/ui-harness.js"></script>' % (json.dumps(os.path.basename(PAGE)), TESTS)
# Самопроверка: виртуальный срок больше срока сценариев в tests/selftest.js, настоящий — с запасом на занятую машину
SELFTEST_BUDGET_SEC = 800
SELFTEST_WAIT_SEC = 900
# Без этого ключа Chrome иногда зависает навсегда при виртуальном времени: scrollIntoView ждёт поток компоновщика,
# а тот ждёт срока кадра по виртуальным часам, которые стоят, пока занят главный поток. Со страницей это не связано.
NO_COMPOSITOR_THREAD = "--disable-threaded-compositing"


def fixture_of():
    """Сценарии не на эталонном наборе — FIXTURE_OF в tests/selftest.js: одно место на оба запуска."""
    with open(os.path.join(ROOT, TESTS, "selftest.js"), encoding="utf-8") as f:
        m = re.search(r"const FIXTURE_OF = \{(.*?)\};", f.read())
    return dict(re.findall(r'"([\w.-]+)":\s*"([\w-]+)"', m.group(1))) if m else {}


# Правило 4 check_cards: сценарий «страница без карточки» идёт по разу на каждый тег карточки, без этого тега
CARDS_ABSENT = "ui-cards-absent.js"
CARD_TAG = re.compile(r'[ \t]*<script (?:type="module" )?src="((?:proto-\d+/)?cards/[^"?]+)(?:\?v=[0-9a-fA-F]*)?"></script>\n?')
# Сборщик ошибок страницы с самой загрузки: до кода страницы, в <head>
ERRORS = ('<script>window.UI_CARD_ABSENT=%s;window.UI_ERRORS=[];'
          'addEventListener("error",e=>UI_ERRORS.push(String(e.message||e.type)+" "+(e.filename||"").split("/").pop()+":"+(e.lineno||"")));'
          'addEventListener("unhandledrejection",e=>UI_ERRORS.push("unhandledrejection: "+String(e.reason&&e.reason.message||e.reason)));</script>')


def card_tags(page_text):
    """Пути карточек страницы по порядку тегов: cards/… и proto-NN/cards/…."""
    return [m.group(1) for m in CARD_TAG.finditer(page_text)]


# --jobs auto: один сценарий — один Chrome; процессор он грузит мало (виртуальное время). Поэтому предел — свободная
# память за вычетом запаса машине (редактор, сессии), а ядра — второй предел: не больше половины. Памяти прогону
# отводится его пик в прошлый раз с запасом (COST_FILE); прогону без замера — JOB_MEM_GB. Замер 2026-12-05 (103
# прогона): у ста — 0,5–0,9 ГБ, у трёх — 1,0–1,3 ГБ, ui-jump.js целиком — 4 ГБ (отсюда его части).
JOB_MEM_GB = 2.2
JOB_SPARE_GB = 1.5
JOB_MEM_MARGIN = 1.25
JOB_MEM_MIN_GB = 0.6
# Замер прогонов на этой машине: время и пик памяти (PSS всех процессов его Chrome). Файл — во временной папке машины:
# он не общий и не в git, его нет — все прогоны без замера, порядок — как в списке
COST_FILE = os.path.join(tempfile.gettempdir(), "consolem-check-ui-cost.json")
PARTS = re.compile(r"^// check_ui: частей (\d+)", re.M)


def jobs_auto():
    """(число сценариев сразу, строка-пояснение, память на прогоны в ГБ или None): считается заново при каждом запуске — добавили память или ядра, станет больше."""
    cores = os.cpu_count() or 1
    free = None
    try:
        with open("/proc/meminfo") as f:
            free = int(re.search(r"MemAvailable:\s+(\d+) kB", f.read()).group(1)) / 1024 / 1024
    except (OSError, AttributeError):
        pass
    if free is None:  # не Linux: память не узнать — по одному, как раньше
        return 1, f"память не узнать, ядер {cores}", None
    n = max(1, cores // 2)
    return n, f"до {n}, память {max(free - JOB_SPARE_GB, 0):.1f} ГБ: свободно {free:.1f} ГБ, ядер {cores}", free - JOB_SPARE_GB


def cost_load():
    try:
        with open(COST_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def cost_save(cost):
    try:
        tmp = COST_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cost, f, ensure_ascii=False, indent=1, sort_keys=True)
        os.replace(tmp, COST_FILE)
    except OSError:
        pass


def run_key(scenario, drop, part):
    return f"{os.path.relpath(scenario, ROOT)}|{drop or ''}|{part[0] if part else ''}"


class PeakMem:
    """Пик памяти Chrome одного прогона: сумма PSS процессов, в чьей строке запуска есть его временная папка (Linux)."""

    def __init__(self, mark):
        self.mark, self.peak, self.stop = mark.encode(), 0, threading.Event()
        self.on = os.path.isdir("/proc")
        if self.on:
            self.t = threading.Thread(target=self.loop, daemon=True)
            self.t.start()

    def sample(self):
        total = 0
        for pid in os.listdir("/proc"):
            if not pid.isdigit():
                continue
            try:
                with open(f"/proc/{pid}/cmdline", "rb") as f:
                    if self.mark not in f.read():
                        continue
                with open(f"/proc/{pid}/smaps_rollup") as f:
                    total += sum(int(l.split()[1]) for l in f if l.startswith("Pss:"))
            except (OSError, ValueError, IndexError):
                pass
        self.peak = max(self.peak, total)

    def loop(self):
        while not self.stop.wait(0.5):
            self.sample()

    def done(self):
        """Пик в ГБ или None (не Linux)."""
        if not self.on:
            return None
        self.stop.set()
        self.t.join()
        return self.peak / 1024 / 1024


def run(scenario, query, absent=False, drop=None, part=None):
    """absent — сценарий «страница без карточки»: в <head> сборщик ошибок, drop — путь карточки, чей тег убран;
    part — (i, N): прогон i из N частей сценария. Итог — (строки сценария, секунд, пик памяти в ГБ или None)."""
    with open(os.path.join(ROOT, PAGE), encoding="utf-8") as f:
        page = f.read()
    with open(scenario, encoding="utf-8") as f:
        code = f.read()
    if absent:
        if drop:
            page = CARD_TAG.sub(lambda m: "" if m.group(1) == drop else m.group(0), page)
        page = page.replace("<head>", "<head>" + ERRORS % json.dumps(drop), 1)
    if part:
        page = page.replace("<head>", "<head><script>window.UI_PART=%s;</script>" % json.dumps(list(part)), 1)
    page = page.replace("<head>", '<head><base href="file://%s/">' % ROOT, 1)
    page = page.replace("</body>", HELPERS + "<script>" + code + "</script></body>", 1)
    tmp = tempfile.mkdtemp(prefix="consolem-ui-")
    t0, mem = time.time(), PeakMem(tmp)
    try:
        path = os.path.join(tmp, "page.html")
        with open(path, "w", encoding="utf-8") as f:
            f.write(page)
        chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
        res = headless.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--allow-file-access-from-files", NO_COMPOSITOR_THREAD,
             f"--user-data-dir={tmp}/profile", "--window-size=1600,1000", "--virtual-time-budget=180000", "--dump-dom", "file://" + path + query],
            timeout=300, env=dict(os.environ, TZ=TZ))
    finally:
        gb = mem.done()
        shutil.rmtree(tmp, ignore_errors=True)
    m = re.search(r'<script type="text/plain" id="__ui">(.*?)</script>', res.stdout, re.S)
    return (json.loads(m.group(1)) if m else ["FAIL  сценарий не дошёл до конца"]), time.time() - t0, gb


def selftest_missing(log):
    """Отчёта нет: что успела сказать страница. log — вывод Chrome с --enable-logging=stderr, selftest.js пишет туда каждый итог."""
    done = set(re.findall(r"SELFTEST done ([\w.-]+)", log))
    with open(os.path.join(ROOT, TESTS, "selftest.js"), encoding="utf-8") as f:
        names = re.findall(r'"(ui-[\w-]+\.js)"', re.search(r"const SCENARIOS = \[(.*?)\];", f.read()).group(1))
    left = [n for n in names if n not in done]
    if left:
        return f"не отчитались: {', '.join(left)}"
    return "все сценарии отчитались, итог страницы не пришёл" + (": страница его написала, отчёт потерян" if re.search(r"SELFTEST (pass|fail) ", log) else "")


def selftest(query):
    """Прототип с ?selftest: сценарии гоняет сама страница, итог — data-selftest у <html>."""
    tmp = tempfile.mkdtemp(prefix="consolem-selftest-")
    try:
        chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
        url = "file://" + os.path.join(ROOT, PAGE) + "?selftest" + query.replace("?", "&")
        res = headless.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--allow-file-access-from-files", NO_COMPOSITOR_THREAD,
             f"--user-data-dir={tmp}/profile", "--window-size=1600,1000", "--virtual-time-budget=" + str(SELFTEST_BUDGET_SEC * 1000), "--dump-dom", "--enable-logging=stderr", url],
            timeout=SELFTEST_WAIT_SEC, env=dict(os.environ, TZ=TZ))
    except subprocess.TimeoutExpired as e:
        log = e.stderr.decode(errors="replace") if isinstance(e.stderr, bytes) else (e.stderr or "")
        print(f"Самопроверка не кончилась за {SELFTEST_WAIT_SEC} с: {selftest_missing(log)}")
        print("RESULT fail")
        return 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    state = re.search(r'data-selftest="(\w+)"', res.stdout)
    head = re.search(r'<div id="selftest"[^>]*><b[^>]*>(.*?)</b>', res.stdout, re.S)
    print(head.group(1) if head else "Самопроверка не дошла до конца")
    print(f"RESULT {state.group(1) if state else 'fail'}")
    return 0 if state and state.group(1) == "pass" else 1


def set_check():
    """Набор файлов страницы (tools/check_set.py): метки ?v=, повтор имён, теги прототипа, опоры карты
    кода (tools/outline.py --check), у страницы ES-модулей — связи модулей (tools/esm_imports.py). Основной макет без
    опор — отказ; прототип — только предупреждение: старые прототипы сделаны до нынешних соглашений."""
    return check_set.main(os.path.join(ROOT, PAGE))


def main():
    args = sys.argv[1:]
    query = ""
    if "--latency" in args:
        i = args.index("--latency")
        query = f"?latency={int(args[i + 1])}"
        del args[i:i + 2]
    # Сценарии независимы: у каждого своя копия страницы и свой профиль Chrome. Предел — память машины, не сценарии
    # По умолчанию --jobs auto (docs/tests-reorg.md, О14): ~220 с против ~10,5 мин в один поток; --jobs 1 — по одному
    want = "auto"
    if "--jobs" in args:
        i = args.index("--jobs")
        want = args[i + 1]
        del args[i:i + 2]
    jobs, budget = 1, None
    if want == "auto":
        jobs, why, budget = jobs_auto()
        print(f"jobs auto: {why}")
    elif want != "auto":
        jobs = max(1, int(want))
    set_bad = set_check()
    if "--selftest" in args:
        res = selftest(query)
        if set_bad:  # самопроверка уже напечатала свой RESULT — последняя строка должна сказать правду
            print("RESULT fail (набор файлов: tools/check_set.py)")
        return max(res, set_bad)
    # Сценарии — tests/ui-*.js, кроме самих помощников
    files = args or sorted(f for f in glob.glob(os.path.join(ROOT, TESTS, "ui-*.js")) if not f.endswith("ui-harness.js"))
    fixtures = fixture_of()
    failed = set_bad
    with open(os.path.join(ROOT, PAGE), encoding="utf-8") as fp:
        cards = card_tags(fp.read())
    runs = []
    for f in files:
        fx = fixtures.get(os.path.basename(f))
        q = query + (("&" if query else "?") + "fixture=" + fx if fx else "")
        absent = os.path.basename(f) == CARDS_ABSENT
        with open(f, encoding="utf-8") as fp:
            m = PARTS.search(fp.read())
        n = int(m.group(1)) if m else 1
        for drop in (cards or [None]) if absent else [None]:
            for i in range(n):
                runs.append((f, q, absent, drop, (i, n) if n > 1 else None))
    cost = cost_load()
    key = lambda r: run_key(r[0], r[3], r[4])
    # Сначала долгие (без замера — первыми: их время неизвестно), чтобы последним не остался один долгий прогон
    order = sorted(range(len(runs)), key=lambda k: -cost.get(key(runs[k]), {}).get("sec", 1e9))
    need = lambda k: max(cost[key(runs[k])]["gb"] * JOB_MEM_MARGIN, JOB_MEM_MIN_GB) if cost.get(key(runs[k]), {}).get("gb") else JOB_MEM_GB
    results, shown = {}, 0

    def flush():
        # Итог сценария печатается, как только готовы он и все прогоны до него: порядок вывода тот же, что при --jobs 1
        nonlocal shown, failed
        while shown < len(runs) and shown in results:
            (f, q, absent, drop, part), lines = runs[shown], results[shown]
            bad = [x for x in lines if not x.startswith("PASS")]
            failed += len(bad)
            without = f" без {drop}" if drop else ""
            part_s = f", часть {part[0] + 1} из {part[1]}" if part else ""
            print(f"== {os.path.relpath(f, ROOT)}{without}{part_s}{' ' + query if query else ''}: {len(lines) - len(bad)} из {len(lines)}", flush=True)
            for x in lines:
                print("   " + x)
            shown += 1

    # Прогон стартует, если свободно место (jobs) и, при --jobs auto, хватает памяти по замеру; один прогон идёт всегда
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        running, used = {}, 0.0
        while order or running:
            for k in list(order):
                if len(running) >= jobs:
                    break
                if running and budget is not None and used + need(k) > budget:
                    continue
                order.remove(k)
                f, q, absent, drop, part = runs[k]
                running[pool.submit(run, f, q, absent, drop, part)] = (k, need(k))
                used += need(k)
            fin, _ = wait(running, return_when=FIRST_COMPLETED)
            for fut in fin:
                k, gb_need = running.pop(fut)
                used -= gb_need
                lines, sec, gb = fut.result()
                results[k] = lines
                cost[key(runs[k])] = {"sec": round(sec, 1), **({"gb": round(gb, 2)} if gb else {})}
            flush()
    cost_save(cost)
    print(f"RESULT {'fail' if failed else 'pass'}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
