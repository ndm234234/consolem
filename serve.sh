#!/bin/sh
# Консоль (React) локально: сборка webui/, сервер на 127.0.0.1 и браузер. Нужны Node.js 22 и python3.
# Старая консоль — serve.old.sh. Остановить — Ctrl+C.
cd "$(dirname "$0")" || exit 1
# Как на Pages: та же сборка, рядом config.json с учебными данными (webui/tools/site.mjs)
PAGE=webui/dist/site/index.html
if command -v pnpm >/dev/null; then PNPM=pnpm; else PNPM="npx --yes pnpm@12"; fi
if command -v node >/dev/null; then
  echo "Собираю консоль…"
  (cd webui && $PNPM install --frozen-lockfile --silent && rm -rf dist/site && node tools/site.mjs dist/site --console) || exit 1
elif [ ! -f "$PAGE" ]; then
  echo "Нет Node.js: установи версию 22 или новее, https://nodejs.org"
  exit 1
fi
exec python3 tools/serve_local.py "$PAGE"
