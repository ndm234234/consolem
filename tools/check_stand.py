#!/usr/bin/env python3
"""Внешний режим целиком: клиент по HTTP и SSE, CORS со страницы с диска, прототип против стенда.

Поднимает образец тестового стенда (node tools/serve_api.mjs — встроенный сервер за HTTP с CORS и SSE),
открывает в headless Chrome с диска (Origin: null) tests/api.html?api=<стенд> и
index.html?api=<стенд>&selftest и ждёт отчёты: страницы присылают их POST-запросом.
Это те же критерии готовности, что у бэкенда (api/BACKEND.md, «Когда готово»).

Без флагов прогоняются: тесты API на эталонном наборе с остановленными часами, они же на профиле
one-domain на настоящих часах (так, как их гоняет система, которая умеет часть контракта), самопроверка
прототипа. С --fixture и --clock — только тесты API с ними; самопроверка — если набор demo.

Запуск из корня репозитория:
  python3 tools/check_stand.py                       против образца стенда
  python3 tools/check_stand.py https://адрес-стенда  против стенда бэкенда (отчёты — на локальный приёмник)
  python3 tools/check_stand.py https://адрес-стенда --fixture one-domain --clock real
  python3 tools/check_stand.py https://адрес-стенда --layer mechanism,profile:vms.camera/1
                                                     только тесты этих слоёв (покрытие тогда не проверяется)
                                                     стенд с набором профиля и часами, которые не остановить
Код выхода 1, если что-то не прошло или отчёт не пришёл.
"""
import http.server
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse

import cli_paths  # noqa: E402
import headless  # noqa: E402

API = cli_paths.opt("api", "api")
TESTS = cli_paths.opt("tests", "tests")
PAGE = cli_paths.opt("page", "index.html")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Срок одной страницы. 2026-12-15: самопроверка против стенда — 62 сценария по одному — шла 1065 с и вся прошла, а срок
# 900 с обрывал её. Зависший сценарий сам становится отказом через 240 с (LIMIT_SEC в tests/selftest.js)
WAIT_SEC = 1800
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_ui  # noqa: E402
from check_ui import selftest_missing  # noqa: E402

check_ui.TESTS = TESTS  # selftest_missing читает selftest.js из той же папки тестов


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def receiver():
    """Приёмник отчётов: страница с диска шлёт отчёт POST-запросом сюда (CORS — для Origin: null)."""
    got = []
    done = threading.Event()

    class H(http.server.BaseHTTPRequestHandler):
        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin") or "*")

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_POST(self):
            got.append(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8"))
            self.send_response(204)
            self._cors()
            self.end_headers()
            done.set()

        def log_message(self, *a):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, got, done


def run_page(page, stand, report):
    srv, got, done = report
    got.clear()
    done.clear()
    to = f"http://127.0.0.1:{srv.server_address[1]}/report"
    sep = "&" if "?" in page else "?"
    url = "file://" + os.path.join(ROOT, page) + f"{sep}api={urllib.parse.quote(stand, safe=':/')}&report={urllib.parse.quote(to, safe=':/')}"
    profile = tempfile.mkdtemp(prefix="consolem-stand-")
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
    browser = subprocess.Popen(
        [chrome, "--headless=new", headless.NO_CLONE, "--disable-gpu", "--no-sandbox", "--no-first-run", "--allow-file-access-from-files",
         f"--user-data-dir={profile}", "--window-size=1600,1000", "--remote-debugging-port=0", "--enable-logging=stderr", url],
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors="replace")
    log = []
    reader = threading.Thread(target=lambda: log.extend(browser.stderr), daemon=True)
    reader.start()
    started = time.time()
    try:
        done.wait(WAIT_SEC)
    finally:
        browser.kill()
        browser.wait()
        reader.join(5)
        shutil.rmtree(profile, ignore_errors=True)
    if not got:
        return False, f"отчёт не пришёл за {WAIT_SEC} с" + (f": {selftest_missing(''.join(log))}" if "selftest" in page else "")
    text = got[-1].rstrip()
    lines = [l for l in text.splitlines() if not l.startswith("PASS")]
    # Отказы — всегда: подпись проверки может занять несколько строк и вытеснить их из хвоста
    fails = [l for l in lines[:-12] if l.startswith(("FAIL", "LAYER"))]
    return text.endswith("RESULT pass"), "\n".join(fails + lines[-12:]) + f"\n({time.time() - started:.0f} с)"


def main():
    args = sys.argv[1:]
    flags = {}
    for flag in ("fixture", "clock", "layer"):
        if f"--{flag}" in args:
            i = args.index(f"--{flag}")
            flags[flag] = args[i + 1]
            del args[i:i + 2]
    stand = args[0] if args else None
    node = None
    if not stand:
        port = free_port()
        node = subprocess.Popen(["node", os.path.join(ROOT, "tools", "serve_api.mjs"), str(port), *cli_paths.passthrough(api=API, tests=TESTS)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        stand = f"http://127.0.0.1:{port}"
        time.sleep(1)
    report = receiver()
    ok = True
    try:
        if flags:
            pages = [(f"Тесты API ({', '.join(f'{k} {v}' for k, v in flags.items())})", f"{TESTS}/api.html?" + urllib.parse.urlencode(flags))]
            if flags.get("fixture", "demo") == "demo" and "layer" not in flags:
                pages.append(("Макет ?selftest", f"{PAGE}?selftest"))
        else:
            pages = [
                ("Тесты API", f"{TESTS}/api.html"),
                ("Тесты API (профиль one-domain, часы идут)", f"{TESTS}/api.html?fixture=one-domain&clock=real"),
                ("Макет ?selftest", f"{PAGE}?selftest"),
            ]
        for name, page in pages:
            passed, text = run_page(page, stand, report)
            ok &= passed
            print(f"== {name} против {stand}: {'pass' if passed else 'fail'}\n{text}")
    finally:
        report[0].shutdown()
        if node:
            node.kill()
    print(f"RESULT {'pass' if ok else 'fail'}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
