#!/usr/bin/env python3
"""Какие проверки запускать после правки: одна таблица путей для React и api/ (docs/tests-reorg.md, О17).

Уровни (docs/tests-reorg.md, 4.1):
  У1 — после каждой правки, сессия запускает сама: задетое, минуты;
  У2 — перед push: шире, до ~5 мин;
  У3 — CI на каждый push и ночь: всё целиком. Сессия его не ждёт, сайт ждёт. Локально весь набор сценариев — только при
       переносе прототипа в консоль, по слову владельца макета (2026-12-17): --full. Задето общее (api/, стили, обвязка) —
       тесты API и основные сценарии (webui/tools/test-map.mjs, MAIN).

Запуск из корня репозитория:
  python3 tools/check_changed.py                 У1 по правке против origin/main (коммиты и рабочий каталог)
  python3 tools/check_changed.py --level 2       У2, перед push
  python3 tools/check_changed.py --level 2 --full  перенос прототипа: вместо выбора — весь набор сценариев
  python3 tools/check_changed.py --run           то же и сразу выполнить (по порядку; итог — сколько не прошло)
  python3 tools/check_changed.py --base HEAD     правка против другого коммита
  python3 tools/check_changed.py ФАЙЛ…           для названных файлов, а не по git
  python3 tools/check_changed.py webui/protos/NN прототип NN целиком, и когда он уже в origin/main
Путь, которого нет в таблице, — все проверки уровня.
Прототип webui/protos/NN/ проверяется сам, а не общая консоль: proto-check.mjs кладёт его поверх копии webui/ в
webui/dist/proto/NN, там же — сборка и сценарии. Общая сборка webui/dist/e2e остаётся прежней.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

API_TESTS = "python3 tools/run_api_tests.py"
CHECK_API = "python3 tools/check_api.py"
LAYERS = "python3 tools/layers.py"
GEN = "cd webui && pnpm gen:check"
RTL = "cd webui && pnpm rtl --check"
CHECK = "cd webui && pnpm check"
E2E1 = "cd webui && pnpm e2e:changed"            # по функциям, с vitest related; путь вне карты — основные сценарии
E2E2 = "cd webui && pnpm e2e:changed --files"    # по файлам
E2E_FULL = "cd webui && CONSOLEM_FULL=1 pnpm e2e"  # весь new-chromium: флаг и очередь — webui/e2e/full-run.ts


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def changed(base):
    """Файлы правки: коммиты от общего предка с base, рабочий каталог и новые файлы."""
    frm = git("merge-base", base, "HEAD").strip()
    files = set(git("diff", "--name-only", "--no-renames", frm, "--").split())
    files |= set(git("ls-files", "--others", "--exclude-standard").split())
    return sorted(f for f in files if not f.startswith(".claude/worktrees/"))


def proto_checks(nn, level):
    """Проверки прототипа webui/protos/NN/ — в его копии репозитория (webui/tools/proto-check.mjs)."""
    folder = os.path.join(ROOT, "webui", "protos", nn)
    if not os.path.isdir(folder):
        return []  # удалён: проверять нечего
    own = sorted(os.path.relpath(os.path.join(d, f), folder).replace(os.sep, "/")
                 for d, _, names in os.walk(os.path.join(folder, "e2e")) for f in names if f.endswith(".spec.ts"))
    # У1 — свои сценарии прототипа; нет своих или У2 — ещё и тесты экранов, которые он задел, по карте.
    # Весь набор — при переносе, уже в webui/ (--full)
    run = (f"pnpm exec playwright test --project=new-chromium {' '.join(own)}" if level == 1 and own
           else f"node ../../../../tools/test-map.mjs proto {nn}")
    return [
        (f"cd webui && node tools/proto-check.mjs {nn}", "вид кода, TypeScript, ESLint и юнит-тесты прототипа"),
        (f"cd webui/dist/proto/{nn}/webui && CONSOLEM_PROTO={nn} pnpm exec vite build --mode e2e --outDir dist/e2e"
         # Обычную сборку берёт builds.spec.ts; прототип в копии уже на месте src
         f" && pnpm build && {run}",
         "сценарии на сборке прототипа; общая dist/e2e не меняется"),
    ]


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
    # ── Прототип ──
    proto = re.match(r"^webui/protos/(\d+)(/|$)", p)
    if proto:
        return proto_checks(proto[1], level)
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
            add(react, "основные сценарии")
        return out
    # ── Контракт и встроенный сервер ──
    if p == "api/openapi.json" or p.startswith("api/profiles/"):
        add(GEN, "типы API React (иначе CI красный у всех)")
        add(LAYERS, "слои правки контракта")
    if p.startswith("api/") and not p.startswith("api/requests/"):
        add(CHECK_API, "целостность контракта, набора и сервера")
        add(API_TESTS, "тесты API (~35 с)")
        add(react, "React на том же сервере: основные сценарии")
        return out
    # ── Старая консоль: заморожена, её не правят и не проверяют ──
    if p.startswith("old/") or re.match(r"^tests/(ui-[^/]+|selftest)\.js$", p):
        return out
    if p.startswith("css/"):
        add(RTL, "src/rtl.css React из css/app.css")
        add(react, "стили React: основные сценарии")
        return out
    if p.startswith("assets/"):
        if p == "assets/one-psim/bridge.css":
            add(RTL, "src/rtl.css React")
        add(react, "React подключает файлы assets/ сам: основные сценарии")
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
        return out
    if p == "tools/layers.py":
        add("python3 tools/check_layers.py", "слои контракта")
        add(CHECK_API, "целостность")
        return out
    if p == "tools/serve_api.mjs":
        add(react, "стенд: основные сценарии")
        return out
    if p == "tools/check_changed.py":
        add("python3 tools/check_changed.py css/app.css webui/src/core/now.ts api/openapi.json docs/x.md", "сам выбор")
        return out
    if re.match(r"^(tests|tools)/", p):
        add(CHECK_API, "общие проверки и обвязка")
        add(API_TESTS, "общие проверки и обвязка")
        return out
    # Пути нет в таблице — всё
    add(CHECK_API, "путь не в таблице")
    add(API_TESTS, "путь не в таблице")
    for c in react_full:
        add(c, "путь не в таблице")
    return out


ORDER = [CHECK_API, LAYERS, GEN, RTL, API_TESTS, "cd webui && pnpm types", "cd webui && pnpm lang", CHECK,
         E2E1, E2E2, E2E_FULL, "cd webui && node tools/proto-check.mjs", "cd webui/dist/proto"]


def plan(files, level, full=False):
    """Команды без повторов: файл → проверки, одна команда — один раз."""
    got = {}
    for f in files:
        for cmd, why in checks(f, level):
            got.setdefault(cmd, []).append(f"{f}: {why}")
    # pnpm check покрывает types, lang и вид кода файлов
    if CHECK in got:
        for cmd in [c for c in got if c.startswith("cd webui && pnpm exec ") or c in (
                "cd webui && pnpm types", "cd webui && pnpm lang", GEN, RTL)]:
            got[CHECK] += got.pop(cmd)
    if E2E2 in got and E2E1 in got:
        got[E2E2] += got.pop(E2E1)
    if full:
        got[E2E_FULL] = ["перенос прототипа: весь набор сценариев"] + got.pop(E2E2, []) + got.pop(E2E1, [])
    rank = lambda c: next((i for i, o in enumerate(ORDER) if c == o or c.startswith((o + " ", o + "/"))), len(ORDER))  # noqa: E731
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
    full = "--full" in args
    if full:
        args.remove("--full")
    if "--run" in args:
        run = True
        args.remove("--run")
    files = [os.path.normpath(a).replace(os.sep, "/") for a in args] or changed(base)
    # Опечатка в номере не должна дать «проверять нечего»; удалённый прототип приходит только из git
    for f in files if args else []:
        proto = re.match(r"^webui/protos/(\d+)(/|$)", f)
        if proto and not os.path.isdir(os.path.join(ROOT, "webui", "protos", proto[1])):
            print(f"Нет прототипа webui/protos/{proto[1]}", file=sys.stderr)
            return 2
    steps = plan(files, level, full)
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
