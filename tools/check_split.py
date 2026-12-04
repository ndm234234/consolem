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


def refuse(what, mp, name, phrase, lns=None):
    try:
        split.split_page(lns or lines2, mp)
        ok(False, "%s: SplitError" % what)
    except split.SplitError as e:
        ok("«%s»" % name in str(e) and phrase in str(e), "%s: SplitError с «%s» и «%s» (%s)" % (what, name, phrase, e))


refuse("before не следующая единица", mp2([{"name": "f", "to": "js/b.js", "before": "asst"}]), "f", "сразу после")
refuse("before нет в странице", mp2([{"name": "f", "to": "js/b.js", "before": "nope"}]), "nope", "(before) найдена 0 раз")
refuse("name — константа", mp2([{"name": "k", "to": "js/b.js", "before": "g"}]), "k", "не объявление function",
       [l.replace("function f(){ return 1; }", "const k = () => 1;") for l in lines2])
refuse("name не найден", mp2([{"name": "zzz", "to": "js/b.js", "before": "g"}]), "zzz", "найдена 0 раз")
refuse("to не из карты", mp2([{"name": "f", "to": "js/zzz.js", "before": "g"}]), "f", "нет в карте")

# join: файл (не первый) без строки-проверки — отказ
bad = dict(f2)
bad["js/c.js"] = bad["js/c.js"].split("\n", 1)[1]
try:
    split.join_files(bad, M1)
    ok(False, "js/c.js без строки-проверки: SplitError")
except split.SplitError as e:
    ok("js/c.js" in str(e), "js/c.js без строки-проверки: SplitError (%s)" % e)

# ── --join из командной строки: карта нужна, только если есть блок перенесённых функций ──
import subprocess  # noqa: E402
import tempfile  # noqa: E402
import time  # noqa: E402

SCRATCH = "/tmp/claude-1000/s/182852382536/scratchpad"
SPLIT = os.path.join(ROOT, "tools", "split.py")


def cli(*args):
    r = subprocess.run([sys.executable, SPLIT] + list(args), capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


os.makedirs(SCRATCH, exist_ok=True)
with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
    for name, fs, mpx in (("без переносов", files, MP), ("с переносами", f2, M1)):
        d = os.path.join(tmp, name.replace(" ", "_"))
        split._write(d, fs)
        out = os.path.join(d, "joined.html")
        nomap = os.path.join(d, "нет_карты.json")
        rc, msg = cli("--join", d, "--out", out, "--map", nomap)
        if name == "без переносов":
            ok(rc == 0 and open(out, encoding="utf-8").read() == text, "--join без блока переносов работает без файла карты")
        else:
            ok(rc == 1 and "карты" in msg and "нет" in msg, "--join с блоком переносов и без карты: отказ с «карты … нет» (%s)" % msg.strip())

# ── настоящие страницы: index.html и прототипы (во временном каталоге вне репозитория) ──
t0 = time.time()
real = os.path.join(ROOT, "index.html")
if not os.path.exists(real):
    ok(False, "index.html не найден")
else:
    with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
        def run_split(sub):
            d = os.path.join(tmp, sub)
            rc, msg = cli(real, "--out", d)
            return rc, msg, d

        def snapshot(d):
            snap = {}
            for dp, _, fns in os.walk(d):
                for fn in fns:
                    with open(os.path.join(dp, fn), "rb") as f:
                        snap[os.path.relpath(os.path.join(dp, fn), d)] = f.read()
            return snap

        rc, msg, d1 = run_split("one")
        ok(rc == 0, "index.html режется (%s)" % msg.strip())
        if rc == 0:
            s1 = snapshot(d1)
            jsf = [p for p in s1 if p.startswith("js/")]
            ok(len(jsf) == 34 and "css/app.css" in s1 and "index.html" in s1 and len(s1) == 36,
               "файлов: 34 js + css/app.css + index.html (js: %d, всего: %d)" % (len(jsf), len(s1)))
            n = s1["index.html"].count(b"\n")
            ok(n < 300, "строк в новом index.html: %d (< 300)" % n)
            print("     размеры, байт: index.html %d, css/app.css %d, js: всего %d, больший %s %d, меньший %s %d" % (
                len(s1["index.html"]), len(s1["css/app.css"]), sum(len(s1[p]) for p in jsf),
                *max(((p, len(s1[p])) for p in jsf), key=lambda x: x[1]), *min(((p, len(s1[p])) for p in jsf), key=lambda x: x[1])))
            rc2, msg2, d2 = run_split("two")
            ok(rc2 == 0 and snapshot(d2) == s1, "два разреза подряд дают одинаковые байты всех файлов")
            joined = os.path.join(tmp, "joined.html")
            rc3, msg3 = cli("--join", d1, "--out", joined)
            with open(real, "rb") as f1, open(joined, "rb") as f2b:
                same = rc3 == 0 and f1.read() == f2b.read()
            ok(same, "--join набора даёт байт в байт исходный index.html (%s)" % msg3.strip())
        print("\nПрототипы index_*.html:")
        for fn in sorted(x for x in os.listdir(ROOT) if x.startswith("index_") and x.endswith(".html")):
            rc, msg = cli(os.path.join(ROOT, fn), "--out", os.path.join(tmp, "p_" + fn))
            print("  %-60s %s" % (fn, "режется" if rc == 0 else msg.strip().replace("Ошибка: ", "")))
    print("     разрезы настоящих страниц: %.1f с" % (time.time() - t0))

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
