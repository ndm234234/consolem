#!/usr/bin/env python3
"""Какие проверки запускать после правки: одна таблица путей для старой консоли, React и api/ (docs/tests-reorg.md, О17).

Уровни (docs/tests-reorg.md, 4.1):
  У1 — после каждой правки, сессия запускает сама: задетое, минуты;
  У2 — перед push: шире, до ~5 мин;
  У3 — CI на каждый push и ночь: всё целиком. Сессия его не ждёт и сама полный набор не гоняет — только по слову владельца.

Запуск из корня репозитория:
  python3 tools/check_changed.py                 У1 по правке против origin/main (коммиты и рабочий каталог)
  python3 tools/check_changed.py --level 2       У2, перед push
  python3 tools/check_changed.py --run           то же и сразу выполнить (по порядку; итог — сколько не прошло)
  python3 tools/check_changed.py --base HEAD     правка против другого коммита
  python3 tools/check_changed.py ФАЙЛ…           для названных файлов, а не по git
Путь, которого нет в таблице, — все проверки уровня.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Старая консоль: «дерево, кэш, поиск, выбор, список, фильтр, поток» — здесь check_perf --quick (CLAUDE.md)
PERF = re.compile(
    r"^(js/(tree[^/]*|data-kinds|boot|found-filter|long-list|pager|tables|bulk-ops|shell|paint|queue|net-poll)\.js"
    r"|api/units\.js)$")

API_TESTS = "python3 tools/run_api_tests.py"
CHECK_API = "python3 tools/check_api.py"
CHECK_UI = "python3 tools/check_ui.py"           # --jobs auto по умолчанию
CHECK_PERF = "python3 tools/check_perf.py --quick"
LAYERS = "python3 tools/layers.py"
GEN = "cd webui && pnpm gen:check"
RTL = "cd webui && pnpm rtl --check"
CHECK = "cd webui && pnpm check"
E2E1 = "cd webui && pnpm e2e:changed"            # по функциям, с vitest related; путь вне карты — весь прогон
E2E2 = "cd webui && pnpm e2e:changed --files"    # по файлам


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def changed(base):
    """Файлы правки: коммиты от общего предка с base, рабочий каталог и новые файлы."""
    frm = git("merge-base", base, "HEAD").strip()
    files = set(git("diff", "--name-only", "--no-renames", frm, "--").split())
    files |= set(git("ls-files", "--others", "--exclude-standard").split())
    return sorted(f for f in files if not f.startswith(".claude/worktrees/"))


def checks(path, level):
    """Проверки для одного пути: список (команда, зачем). Пустой — проверять нечего."""
    p = path
    react = E2E1 if level == 1 else E2E2
    react_full = (CHECK if level == 2 else None, react)
    out = []
    add = lambda cmd, why: cmd and out.append((cmd, why))  # noqa: E731
    if re.search(r"^(docs/|api/requests/|prompts/|\.claude/)|\.md$|^protos\.html$", p):
        return out
    if p.startswith(".github/workflows/"):
        return out  # CI проверит сам себя
    # ── React ──
    if p.startswith("webui/"):
        w = p[6:]
        if re.match(r"^(tsconfig[^/]*\.json|eslint\.config\.js|eslint/|guards/)", w):
            add(CHECK, "настройка проверок React")
        elif re.match(r"^(src|lang|e2e)/", w):
            add(react, "сценарии и юнит-тесты по карте")
            if level == 2:
                add(CHECK, "весь pnpm check (с кэшем ~15–30 с)")
            else:
                add("cd webui && pnpm types", "TypeScript целиком (2 с)")
                if re.match(r"^src/.+\.(tsx?|css)$|^e2e/.+\.ts$", w):
                    add(f"cd webui && pnpm exec eslint --cache --cache-strategy content "
                        f"--cache-location node_modules/.cache/eslint/ --max-warnings 0 {w}", "ESLint файла")
                # Эталон журнала записей пишет сценарий (JOURNAL=write), не человек
                if not re.match(r"^e2e/app/__journal__/.+\.json$", w):
                    add(f"cd webui && pnpm exec prettier --cache --check {w}", "вид кода файла")
                if w.startswith("lang/"):
                    add("cd webui && pnpm lang", "словари")
        else:
            # Сборка, обвязка сценариев, библиотеки, инструменты webui/tools — всё
            add(CHECK, "сборка, обвязка или библиотеки React")
            add(react, "весь new-chromium и old (e2e:changed решит сам)")
        return out
    # ── Контракт и встроенный сервер ──
    if p == "api/openapi.json" or p.startswith("api/profiles/"):
        add(GEN, "типы API React (иначе CI красный у всех)")
        add(LAYERS, "слои правки контракта")
    if p.startswith("api/") and not p.startswith("api/requests/"):
        add(CHECK_API, "целостность контракта, набора и сервера")
        add(API_TESTS, "тесты API (~35 с)")
        add(CHECK_UI, "сценарии старой консоли: сервер общий")
        add(react, "React на том же сервере: e2e:changed возьмёт весь new-chromium и old")
        if PERF.match(p):
            add(CHECK_PERF, "склад и поиск встроенного сервера — скорость на large")
        return out
    # ── Старая консоль ──
    if p == "index.html" or re.match(r"^(js|cards|css)/", p):
        add(CHECK_API, "целостность")
        add(CHECK_UI, "сценарии старой консоли")
        add(react, "проект old в Playwright (и весь React при правке css/)")
        if p == "css/app.css":
            add(RTL, "src/rtl.css React из css/app.css")
        if PERF.match(p):
            add(CHECK_PERF, "дерево, кэш, поиск, выбор, список, фильтр или поток — скорость на large")
        return out
    if p.startswith("assets/"):
        if p == "assets/one-psim/bridge.css":
            add(RTL, "src/rtl.css React")
        add(CHECK_UI, "файлы страницы старой консоли")
        add(react, "React подключает файлы assets/ сам: весь прогон")
        return out
    m = re.match(r"^tests/(ui-[^/]+\.js)$", p)
    if m and m.group(1) != "ui-harness.js":
        add(f"{CHECK_UI} {p}", "сам сценарий")
        return out
    if re.match(r"^tests/api-[^/]+\.js$", p):
        add(API_TESTS, "тесты API")
        return out
    if p in ("tests/harness.js", "tests/layers.js", "tools/api_tests_registry.mjs"):
        add(API_TESTS, "тесты API")
        add("python3 tools/check_test_layers.py", "слои тестов API")
        return out
    if p == "tools/outline.py":
        add("python3 tools/check_outline.py", "карта кода")
        add(CHECK_UI, "опоры карты в check_ui")
        return out
    if p == "tools/layers.py":
        add("python3 tools/check_layers.py", "слои контракта")
        add(CHECK_API, "целостность")
        return out
    if p == "tools/serve_api.mjs":
        add(react, "стенд сценариев: весь new-chromium и old")
        return out
    if p == "tools/check_changed.py":
        add("python3 tools/check_changed.py js/tree.js webui/src/core/now.ts api/openapi.json docs/x.md", "сам выбор")
        return out
    if re.match(r"^(tests|tools)/", p):
        add(CHECK_API, "общие проверки и обвязка")
        add(CHECK_UI, "общие проверки и обвязка")
        add(API_TESTS, "общие проверки и обвязка")
        return out
    # Страница прототипа и его файлы: проверки — когда прототип готов (CLAUDE.md, «Проверки прототипа»)
    m = re.match(r"^(index_(\d+)[^/]*\.html|proto-(\d+)/)", p)
    if m:
        return [("python3 tools/check_ui.py --page <страница прототипа>", "только когда прототип готов")]
    # Пути нет в таблице — всё
    add(CHECK_API, "путь не в таблице")
    add(CHECK_UI, "путь не в таблице")
    add(API_TESTS, "путь не в таблице")
    for c in react_full:
        add(c, "путь не в таблице")
    return out


ORDER = [CHECK_API, LAYERS, GEN, RTL, API_TESTS, "cd webui && pnpm types", "cd webui && pnpm lang", CHECK,
         CHECK_UI, E2E1, E2E2, CHECK_PERF]


def plan(files, level):
    """Команды без повторов: файл → проверки, одна команда — один раз."""
    got = {}
    for f in files:
        for cmd, why in checks(f, level):
            got.setdefault(cmd, []).append(f"{f}: {why}")
    # check_ui целиком покрывает и отдельные сценарии
    if CHECK_UI in got:
        for cmd in [c for c in got if c.startswith(CHECK_UI + " ")]:
            got[CHECK_UI] += got.pop(cmd)
    # pnpm check покрывает types, lang и вид кода файлов
    if CHECK in got:
        for cmd in [c for c in got if c.startswith("cd webui && pnpm exec ") or c in (
                "cd webui && pnpm types", "cd webui && pnpm lang", GEN, RTL)]:
            got[CHECK] += got.pop(cmd)
    if E2E2 in got and E2E1 in got:
        got[E2E2] += got.pop(E2E1)
    rank = lambda c: next((i for i, o in enumerate(ORDER) if c == o or c.startswith(o + " ")), len(ORDER))  # noqa: E731
    return sorted(got.items(), key=lambda kv: (rank(kv[0]), kv[0]))


def main():
    args = sys.argv[1:]
    level, base, run = 1, "origin/main", False
    if "--level" in args:
        i = args.index("--level")
        level = int(args[i + 1])
        del args[i:i + 2]
    if "--base" in args:
        i = args.index("--base")
        base = args[i + 1]
        del args[i:i + 2]
    if "--run" in args:
        run = True
        args.remove("--run")
    files = args or changed(base)
    steps = plan(files, level)
    print(f"У{level}: файлов {len(files)}, проверок {len(steps)}"
          + ("" if args else f" (против {base})"))
    for cmd, why in steps:
        print(f"  {cmd}")
        for w in why[:4]:
            print(f"      ← {w}")
        if len(why) > 4:
            print(f"      ← и ещё {len(why) - 4}")
    if not steps:
        print("  проверять нечего")
    if not run:
        return 0
    failed = []
    for cmd, _ in steps:
        if "<" in cmd:
            continue
        print(f"\n$ {cmd}", flush=True)
        if subprocess.run(cmd, shell=True, cwd=ROOT).returncode:
            failed.append(cmd)
    print("\nИтог: " + ("всё прошло" if not failed else "не прошло — " + "; ".join(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
