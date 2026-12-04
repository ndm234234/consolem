#!/usr/bin/env python3
"""Проверка сборки для w2c (tools/build_webui.py) без браузера: цельная и разрезанная страница.

Берёт копию репозитория во временном каталоге, строит из цельного index.html и из его разреза
(tools/testcopy.py: index.html ветки — цельный или разрезанный): в собранной странице нет тегов js/ и css/, app.js разрезанной равен склейке js/*.js
по порядку тегов (после шапки сборки), app.css обеих совпадает (кроме перевода строки между файлами css).

Запуск из корня репозитория:
  python3 tools/check_build_webui.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import page_set  # noqa: E402
import testcopy  # noqa: E402

TMP = os.environ.get("CONSOLEM_TMP") or None
failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def run(cwd, *args):
    return subprocess.run([sys.executable] + list(args), cwd=cwd, capture_output=True, text=True)


def rd(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


with tempfile.TemporaryDirectory(prefix="check-build-", dir=TMP) as tmp:
    whole, split = os.path.join(tmp, "whole"), os.path.join(tmp, "split")
    shutil.copytree(ROOT, whole, ignore=shutil.ignore_patterns(".git", "build", "index_*.html", ".superpowers"))
    shutil.copytree(whole, split)
    # обе раскладки при любом index.html ветки: цельный текст (склейка) и набор (tools/testcopy.py)
    try:
        with open(os.path.join(whole, "index.html"), "w", encoding="utf-8", newline="\n") as f:
            f.write(testcopy.whole_text())
        testcopy.write_set(split)
        r = run(split, "tools/stamp.py", "index.html")
        ok(r.returncode == 0, "цельная страница и набор в копии, метки набора: " + (r.stdout + r.stderr)[-200:])
    except Exception as e:  # noqa: BLE001
        ok(False, "цельная страница и набор в копии: %s" % e)
    for d, name in ((whole, "цельная"), (split, "разрезанная")):
        r = run(d, "tools/build_webui.py", "--out", os.path.join(tmp, "out-" + name))
        ok(r.returncode == 0, "сборка из страницы (%s) прошла: %s" % (name, (r.stdout + r.stderr)[-300:] if r.returncode else ""))
    ow, os_ = os.path.join(tmp, "out-цельная"), os.path.join(tmp, "out-разрезанная")
    if failed == 0:
        page = rd(os.path.join(os_, "index.html"))
        ok(not re.search(r'(?:js|css|cards)/[\w.-]+', page), "в собранной странице нет тегов js/, css/, cards/")
        ok(page.count('<script src="app.js?v=') == 1 and page.count('href="app.css?v=') == 1, "по одному тегу app.js и app.css с меткой ?v=")
        tags = page_set.code_tags(rd(os.path.join(split, "index.html")))
        concat = "".join(rd(os.path.join(split, p)) for k, p in tags if k == "js")
        ok(len(concat) > 1000 and rd(os.path.join(os_, "app.js")).endswith("\n" + concat), "app.js разрезанной = склейка js/*.js по порядку тегов")
        ok(rd(os.path.join(os_, "app.css")).replace("\n\n", "\n") == rd(os.path.join(ow, "app.css")).replace("\n\n", "\n"), "app.css разрезанной = app.css цельной (кроме пустых строк)")
        ok(rd(os.path.join(ow, "index.html")).replace("\n\n", "\n").count("<script") == page.replace("\n\n", "\n").count("<script"), "число тегов script в страницах одинаково")
        # Сломанная страница: тег js/ на несуществующий файл — сборка отказывает
        with open(os.path.join(split, "index.html"), "a", encoding="utf-8") as f:
            f.write('<script src="js/net-takogo.js"></script>\n')
        r = run(split, "tools/build_webui.py", "--out", os.path.join(tmp, "out-bad"))
        ok(r.returncode != 0, "тег на несуществующий js/ — сборка отказывает")

print("\nПровалено: %d" % failed if failed else "\nВсе проверки прошли")
sys.exit(1 if failed else 0)
