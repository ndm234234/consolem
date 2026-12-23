#!/usr/bin/env python3
"""Проверка отпечатка прохода за человека (.claude/hooks/walkthrough.py): цель «настроил» без сценария его не получает.

Запуск из корня репозитория, после правки хука:
  python3 tools/check_walkthrough.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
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
sys.exit(1 if failed else 0)
