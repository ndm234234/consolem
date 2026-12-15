#!/bin/sh
# Старая консоль (old/) локально, для сравнения: сервер на 127.0.0.1 и браузер (tools/serve_local.py, нужен python3).
# Консоль на React — serve.sh. Остановить — Ctrl+C.
cd "$(dirname "$0")" && exec python3 tools/serve_local.py old/index.html
