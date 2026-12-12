#!/usr/bin/env python3
"""Макет локально, без GitHub Pages: простой сервер из корня репозитория и браузер со страницей.

  python3 tools/serve_local.py                   index.html
  python3 tools/serve_local.py index_NN_….html   прототип (или путь к его файлу)

Новую консоль (React) собирают и открывают serve.webgui.bat, serve.webgui.command и serve.webgui.sh.
Обычно его зовут serve.bat (Windows), serve.command (macOS) и serve.sh (Linux, macOS) из корня: двойной щелчок, на serve.bat можно
перетащить страницу прототипа. Двойной щелчок по index.html сам не работает: браузер не грузит ES-модули по file://.
API встроен в страницу, поэтому другого сервера не нужно.

Отличия от «python -m http.server»: тип .js задан явно (на Windows реестр часто даёт text/plain, и браузер модуль
не выполняет), кэша нет (правка видна после F5), только 127.0.0.1, порт — первый свободный от 8765.
Остановить — Ctrl+C или закрыть окно.
"""
import functools
import http.server
import os
import socket
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
         ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm"}


class Handler(http.server.SimpleHTTPRequestHandler):
    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        if ext in TYPES:
            return TYPES[ext] + ("; charset=utf-8" if TYPES[ext].startswith(("text/", "application/json")) else "")
        return super().guess_type(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # тихо: в окне — только адрес и ошибки
        if args and str(args[1])[:1] in "45":
            sys.stderr.write("%s\n" % (fmt % args))


def free_port(start=8765):
    for port in range(start, start + 50):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise SystemExit("нет свободного порта в 8765–8814")


def main():
    page = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else "index.html"
    # Страница — путь от корня (serve.webgui.sh); полный путь прототипа — это его файл в корне
    if os.path.isabs(page) or not os.path.isfile(os.path.join(ROOT, page)):
        page = os.path.basename(page)
    if not os.path.isfile(os.path.join(ROOT, page)):
        raise SystemExit(f"нет страницы {page} в {ROOT}")
    port = free_port()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=ROOT))
    url = f"http://127.0.0.1:{port}/{page}"
    print(f"Макет: {url}\nОстановить — Ctrl+C или закрыть это окно.", flush=True)
    threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
