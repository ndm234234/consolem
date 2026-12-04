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
        ok("«B»" in str(e), "%s: SplitError с «B» (%s)" % (what, e))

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

# ── переносы функций ──
MOVED_HEAD = "// ── Нужны при загрузке этого файла: перенесены при разрезе (tools/split_map.json) ──"


def page2():
    """C: ... // комментарий f / function f / function g ...; D — раздел после последней функции h раздела C."""
    big = body("A", 600) + body("B", 600)
    big += body("C", 300) + ["// первая строка комментария f", "// вторая строка комментария f",
                              "function f(){ return 1; }", "function g(){ return 2; }"] + body("Cx", 300)
    big += ["function h(){", "  return 3;", "}"]
    big += ["// ── D ──", "// о главном", "function asst(){ return 4; }"] + body("Dx", 300)
    return ["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "</style>", "</head>", "<body>",
            "<script>"] + big + ["</script>", "</body>", "</html>", ""]


def mp2(moves):
    return {"css": "css/app.css", "js": MP["js"] + [{"file": "js/d.js", "from": "D"}], "move": moves}


lines2 = page2()
text2 = "\n".join(lines2)
M1 = mp2([{"name": "f", "to": "js/b.js", "before": "g"}])
f2 = split.split_page(lines2, M1)
bt = f2["js/b.js"].split("\n")
ok(bt[-5:] == [MOVED_HEAD, "// первая строка комментария f", "// вторая строка комментария f",
               "function f(){ return 1; }", ""], "f с комментарием — в конце js/b.js после заголовка блока")
ok("function f(" not in f2["js/c.js"] and "комментария f" not in f2["js/c.js"] and "function g(" in f2["js/c.js"],
   "в js/c.js f нет, g на месте")
ok(f2["js/b.js"].count(MOVED_HEAD) == 1 and MOVED_HEAD not in f2["js/c.js"], "один заголовок блока перенесённых функций")
ok(split.join_files(f2, M1) == text2, "перенос: join(split(x)) == x")
v2 = dict(f2)
v2["index.html"] = f2["index.html"].replace('src="js/b.js"', 'src="js/b.js?v=0123abcd"')
ok(split.join_files(v2, M1) == text2, "перенос и ?v=0123abcd: join даёт тот же текст")

# перенос через границу файла: h — последняя функция C, дальше раздел D, before = asst
M2 = mp2([{"name": "h", "to": "js/b.js", "before": "asst"}])
f3 = split.split_page(lines2, M2)
ok(f3["js/b.js"].split("\n")[-5:-1] == [MOVED_HEAD, "function h(){", "  return 3;", "}"], "h — в конце js/b.js")
ok(f3["js/d.js"].split("\n")[1] == "// ── D ──" and "function h(" not in f3["js/c.js"], "раздел D начинает js/d.js, h из C ушла")
ok(split.join_files(f3, M2) == text2, "перенос через границу файла: join(split(x)) == x")

# два переноса в один файл: один заголовок, порядок карты
M3 = mp2([{"name": "f", "to": "js/b.js", "before": "g"}, {"name": "h", "to": "js/b.js", "before": "asst"}])
f4 = split.split_page(lines2, M3)
t4 = f4["js/b.js"]
ok(t4.count(MOVED_HEAD) == 1 and t4.index("function f(") < t4.index("function h("), "два переноса: один заголовок, порядок карты")
ok(split.join_files(f4, M3) == text2, "два переноса: join(split(x)) == x")
# два соседних переноса: f перед g, g перед Cx0
M4 = mp2([{"name": "f", "to": "js/b.js", "before": "g"}, {"name": "g", "to": "js/b.js", "before": "cx0"}])
f5 = split.split_page(lines2, M4)
ok(split.join_files(f5, M4) == text2, "соседние переносы (f перед g, g перед var): join(split(x)) == x")


def refuse(what, mp, name, lns=None):
    try:
        split.split_page(lns or lines2, mp)
        ok(False, "%s: SplitError" % what)
    except split.SplitError as e:
        ok("«%s»" % name in str(e), "%s: SplitError с «%s» (%s)" % (what, name, e))


refuse("before не следующая единица", mp2([{"name": "f", "to": "js/b.js", "before": "asst"}]), "f")
refuse("before нет в странице", mp2([{"name": "f", "to": "js/b.js", "before": "nope"}]), "f")
refuse("name — константа", mp2([{"name": "k", "to": "js/b.js", "before": "g"}]), "k",
       [l.replace("function f(){ return 1; }", "const k = () => 1;") for l in lines2])
refuse("name не найден", mp2([{"name": "zzz", "to": "js/b.js", "before": "g"}]), "zzz")
refuse("to не из карты", mp2([{"name": "f", "to": "js/zzz.js", "before": "g"}]), "f")

# join: файл (не первый) без строки-проверки — отказ
bad = dict(f2)
bad["js/c.js"] = bad["js/c.js"].split("\n", 1)[1]
try:
    split.join_files(bad, M1)
    ok(False, "js/c.js без строки-проверки: SplitError")
except split.SplitError as e:
    ok("js/c.js" in str(e), "js/c.js без строки-проверки: SplitError (%s)" % e)

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
