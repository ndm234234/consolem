#!/usr/bin/env python3
"""Проверка хука прохода за человека (.claude/hooks/walkthrough.py): цель «настроил» без сценария отпечатка не получает,
а снимки без прохода идут только там, где своих правок консоли не было.

Запуск из корня репозитория, после правки хука:
  python3 tools/check_walkthrough.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, ".claude", "hooks"))
import walkthrough  # noqa: E402

failed = 0


def check(what, report, left):
    """left — сколько целей отчёта остались без сценария."""
    global failed
    with tempfile.TemporaryDirectory() as root:
        for path, text in (("api/ACCEPTANCE.md", "**ЦП-01. Камера.** Путь.\n"), ("webui/e2e/react/old.spec.ts", ""),
                           ("report.md", report)):
            os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
            with open(os.path.join(root, path), "w", encoding="utf-8") as f:
                f.write(text)
        got = walkthrough.goals_without_scenario(root, os.path.join(root, "report.md"))
    good = len(got) == left
    print(("PASS " if good else "FAIL ") + what + ("" if good else f": {got}"))
    failed += not good


GOAL = "# Проход\n\n## Цель: камера\n\nВердикт: настроил\n\n"
check("нет строки «Сценарий» — отказ", GOAL, 1)
check("цель из приёмки", GOAL + "Сценарий: ЦП-01\n", 0)
check("файл сценария, пункт списка", GOAL + "- Сценарий: e2e/react/old.spec.ts\n", 0)
check("причина", GOAL + "Сценарий: не нужен — цель ЦП-01 проходит тот же путь\n", 0)
check("жирная подпись строки", GOAL + "**Сценарий:** не нужен — цель ЦП-01 проходит тот же путь\n", 0)
check("пустая причина — отказ", GOAL + "Сценарий: не нужен\n", 1)
check("цели нет в приёмке — отказ", GOAL + "Сценарий: ЦП-99\n", 1)
check("файла нет — отказ", GOAL + "Сценарий: e2e/react/lost.spec.ts\n", 1)
check("ни цели, ни причины — отказ", GOAL + "Сценарий: потом\n", 1)
check("у каждой цели своя строка", GOAL + "Сценарий: ЦП-01\n\n## Цель: сервер\n\nВердикт: настроил\n", 1)
check("две цели в одном разделе, строка одна — отказ", GOAL + "Вердикт: настроил\nСценарий: ЦП-01\n", 1)
check("цель не настроена — сценарий не нужен", "## Цель: камера\n\nВердикт: застрял\n", 0)


def shots(what, allowed, *steps):
    """Снимки без отчёта о проходе: копия репозитория, в ней шаги — файлы (путь, текст) и команды git."""
    global failed
    env = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
           **{f"GIT_{who}_{k}": v for who in ("AUTHOR", "COMMITTER") for k, v in (("NAME", "t"), ("EMAIL", "t@t"))}}
    with tempfile.TemporaryDirectory() as tmp:
        def git(cwd, *args):
            subprocess.run(["git", "-C", cwd, *args], check=True, capture_output=True, env=env)

        def write(cwd, path, text):
            os.makedirs(os.path.dirname(os.path.join(cwd, path)), exist_ok=True)
            with open(os.path.join(cwd, path), "w", encoding="utf-8") as f:
                f.write(text)

        far, main, here = (os.path.join(tmp, d) for d in ("far.git", "main", "here"))
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", far], check=True, env=env)
        subprocess.run(["git", "clone", "-q", far, main], check=True, capture_output=True, env=env)
        write(main, "webui/src/a.tsx", "1")
        write(main, "docs/a.md", "1")
        for args in (("add", "."), ("commit", "-qm", "1"), ("push", "-q", "origin", "HEAD:main"), ("fetch", "-q"),
                     ("worktree", "add", "-q", "-b", "side", here, "origin/main")):
            git(main, *args)
        for step in steps:
            if step == "чужой push":
                write(main, "webui/src/a.tsx", "чужое")
                for args in (("commit", "-qam", "2"), ("push", "-q", "origin", "HEAD:main"), ("fetch", "-q")):
                    git(main, *args)
            elif step[0] == "git":
                git(here, *step[1:])
            else:
                write(here, *step)
        got = walkthrough.untouched(here)
    good = got == allowed
    print(("PASS " if good else "FAIL ") + what)
    failed += not good


COMMIT = (("git", "add", "."), ("git", "commit", "-qm", "своё"))
PUSH = (("git", "push", "-q", "origin", "HEAD:main"), ("git", "fetch", "-q"))
shots("консоль как в main — снимки идут", True)
shots("main ушёл вперёд — снимки идут", True, "чужой push")
shots("чужая правка пришла с rebase — снимки идут", True, "чужой push", ("git", "rebase", "-q", "origin/main"))
shots("правка одних документов — снимки идут", True, ("docs/a.md", "2"), *COMMIT, *PUSH)
shots("правка в файле — отказ", False, ("webui/src/a.tsx", "2"))
shots("новый файл — отказ", False, ("webui/src/b.tsx", "2"))
shots("правка данных сервера — отказ", False, ("api/fixtures/demo.json", "{}"))
shots("запрос команде — снимки идут", True, ("api/requests/a.md", "1"))
shots("свой коммит — отказ", False, ("webui/src/a.tsx", "2"), *COMMIT)
shots("свой коммит уже в main — отказ", False, ("webui/src/a.tsx", "2"), *COMMIT, *PUSH)
shots("свой коммит после rebase в main — отказ", False, ("webui/src/b.tsx", "2"), *COMMIT, "чужой push",
      ("git", "rebase", "-q", "origin/main"), *PUSH)
shots("нет origin/main — отказ", False, ("git", "update-ref", "-d", "refs/remotes/origin/main"))
sys.exit(1 if failed else 0)
