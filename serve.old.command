#!/bin/sh
# Старая консоль (old/) локально на macOS: двойной щелчок в Finder. То же, что serve.old.sh.
cd "$(dirname "$0")" && exec sh serve.old.sh
