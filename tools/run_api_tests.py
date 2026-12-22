#!/usr/bin/env python3
"""Прогнать тесты API без человека: tests/api.html в headless Chrome, отчёт — в консоль.

Страница открывается с диска, как двойным кликом, и проверяет встроенный сервер прототипа.
Итог берётся из data-apitest у <html> и текста отчёта. Петля по HTTP — tools/check_loopback.py.

Запуск из корня репозитория:
  python3 tools/run_api_tests.py [--only "имя теста"] [--fixture one-domain] [--clock real] [--layer mechanism,profile:vms.camera/1] [--tests DIR]
--fixture — набор и с ним возможности системы (по умолчанию demo — весь контракт); --clock real — часы
идут по-настоящему, /test/clock не вызывается: так тесты проходят против системы, чьи часы не остановить.
--layer — только тесты этих слоёв (mechanism, video, profile:<id>); покрытие операций тогда не проверяется.
--tests — папка тестов вместо tests (страница api.html подключает API из соседней папки ../api).
Код выхода 1, если тесты не прошли или отчёт не получен.
"""
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

import cli_paths
import headless

TESTS = cli_paths.opt("tests", "tests")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIMIT = 300  # секунд на весь прогон
MEM = "8G"  # на Linux; обычный прогон занимает до 5,6 ГБ (2026-12-22), общего потолка headless.py ему мало


def main():
    url = "file://" + os.path.join(ROOT, TESTS, "api.html")
    query = {}
    for flag in ("only", "fixture", "clock", "layer"):
        if f"--{flag}" in sys.argv:
            query[flag] = sys.argv[sys.argv.index(f"--{flag}") + 1]
    if query:
        url += "?" + urllib.parse.urlencode(query)
    profile = tempfile.mkdtemp(prefix="consolem-apitest-")
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
    try:
        # Виртуальное время: таймеры страницы идут без ожидания, отчёт снимается, когда прогон закончился
        res = headless.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", f"--user-data-dir={profile}",
             "--virtual-time-budget=120000", "--dump-dom", url], timeout=LIMIT, mem=MEM)
    except subprocess.TimeoutExpired as e:
        print(f"Отчёт не получен: Chrome не закончил за {LIMIT} с. {e.stderr.strip()[-500:]}")
        return 1
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    state = re.search(r'<html[^>]*data-apitest="(\w+)"', res.stdout)
    log = re.search(r'<pre id="apitest-log">(.*?)</pre>', res.stdout, re.S)
    layers = re.search(r'<pre id="apitest-layers">(.*?)</pre>', res.stdout, re.S)
    summary = re.search(r'<strong id="apitest-summary">(.*?)</strong>', res.stdout, re.S)
    if log:
        print(html.unescape(log.group(1)))
    if layers and layers.group(1).strip():
        print(html.unescape(layers.group(1)))
    if summary:
        print(html.unescape(summary.group(1)))
    if not state:
        print("Отчёт не получен: прогон не закончился за отведённое время")
        return 1
    print(f"RESULT {state.group(1)}")
    return 0 if state.group(1) == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
