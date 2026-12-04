#!/usr/bin/env python3
"""Проверка разреза страницы (tools/split.py) на синтетической странице.

Запуск из корня репозитория: python3 tools/check_split.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
failed = 0


def ok(cond, what):
    global failed
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


try:
    import split  # noqa: E402
except ImportError as e:
    print("FAIL tools/split.py не импортируется: %s" % e)
    sys.exit(1)

GUARD = 'if(document.getElementById("learnRefused"))throw new Error("Учебный режим: показ не запущен");'


def body(name, n):
    return ["// ── %s ──" % name] + ["var %s%d = %d;" % (name.lower(), i, i) for i in range(n)]


def page(heads=("A", "B", "C")):
    big = []
    for h in heads:
        big += body(h, 600)
    lines = ["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "p{color:red}", "</style>",
             "</head>", "<body>", "<div>разметка</div>", "<script>", "var small = 1;", "</script>",
             "  <script>"] + big + ["  </script>", "</body>", "</html>", ""]
    return lines


MP = {"css": "css/app.css", "js": [{"file": "js/boot.js", "from": None}, {"file": "js/b.js", "from": "B"},
                                   {"file": "js/c.js", "from": "C"}], "move": []}
lines = page()
text = "\n".join(lines)
files = split.split_page(lines, MP)
ok(set(files) == {"index.html", "css/app.css", "js/boot.js", "js/b.js", "js/c.js"}, "набор файлов")
bl = files["js/b.js"].split("\n")
ok(bl[0] == GUARD and bl[1] == "// ── B ──", "js/b.js: строка-проверка, затем заголовок B")
ok(GUARD not in files["js/boot.js"], "js/boot.js без строки-проверки")
ok(all(v.endswith("\n") for v in files.values()), "у каждого файла перевод строки в конце")
idx = files["index.html"]
ok("var a0 = 0;" not in idx and "var small = 1;" in idx, "в index.html нет большого скрипта, есть малый")
tags = ['  <script src="js/boot.js"></script>', '  <script src="js/b.js"></script>', '  <script src="js/c.js"></script>']
ok("\n".join(tags) in idx, "три тега script src подряд")
ok('<link rel="stylesheet" href="css/app.css">' in idx and "<style>" not in idx, "тег link вместо style")
ok(split.join_files(files, MP) == text, "join(split(x)) == x")

for what, bad in (("нет заголовка B", page(("A", "C"))), ("заголовок B дважды", page(("A", "B", "B", "C")))):
    try:
        split.split_page(bad, MP)
        ok(False, "%s: SplitError" % what)
    except split.SplitError as e:
        ok("B" in str(e), "%s: SplitError с «B» (%s)" % (what, e))

# метка ?v= в адресах не мешает склейке
v = dict(files)
v["index.html"] = idx.replace('src="js/b.js"', 'src="js/b.js?v=1a2f"').replace("css/app.css", "css/app.css?v=0c")
ok(split.join_files(v, MP) == text, "join понимает ?v=<hex>")

# малый скрипт не режется; нет большого — отказ
try:
    split.split_page(["<script>", "var x;", "</script>", ""], MP)
    ok(False, "страница без большого скрипта: SplitError")
except split.SplitError:
    ok(True, "страница без большого скрипта: SplitError")

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
