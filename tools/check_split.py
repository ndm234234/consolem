#!/usr/bin/env python3
"""Проверка разреза страницы (tools/split.py) на синтетической странице.

Запуск из корня репозитория: python3 tools/check_split.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import json
import os
import subprocess
import sys
import tempfile
import time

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

def tmpdir():
    """Временный каталог: CONSOLEM_TMP, если задана, иначе системный."""
    base = os.environ.get("CONSOLEM_TMP") or None
    if base:
        os.makedirs(base, exist_ok=True)
    return tempfile.TemporaryDirectory(dir=base)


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
MOVED_HEAD = "// ── Нужны при загрузке этого файла: перенесены при разрезе (tools/split_map.json). Ниже код не добавлять ──"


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

# после блока перенесённых функций кода добавлять нельзя: понятный отказ
extra = dict(f2)
extra["js/b.js"] = extra["js/b.js"][:-1] + "\nfunction extra(){ return 9; }\n"
try:
    split.join_files(extra, M1)
    ok(False, "лишняя функция после блока перенесённых: SplitError")
except split.SplitError as e:
    ok("после блока перенесённых функций код не добавлять" in str(e), "лишняя функция после блока: SplitError с подсказкой (%s)" % e)
extra["js/b.js"] = f2["js/b.js"][:-1] + "\nvar extra = 9;\n"
try:
    split.join_files(extra, M1)
    ok(False, "лишний код после блока перенесённых: SplitError")
except split.SplitError as e:
    ok("после блока перенесённых функций код не добавлять" in str(e), "лишний var после блока: SplitError с подсказкой")

# заголовок границы — только между единицами и без отступа
def with_header(head_lines):
    big = body("A", 600) + ["function z(){"] + head_lines + ["  var q = 1;", "}"] + body("C", 600)
    return ["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "</style>", "</head>", "<body>",
            "<script>"] + big + ["</script>", "</body>", "</html>", ""]


MPB = {"css": "css/app.css", "js": [{"file": "js/boot.js", "from": None}, {"file": "js/c.js", "from": "C"},
                                    {"file": "js/b.js", "from": "B"}], "move": []}
MPB["js"] = [MPB["js"][0], {"file": "js/b.js", "from": "B"}]
for what, hl, phrase in (("заголовок с отступом внутри функции", ["  // ── B ──"], "внутри"),
                         ("заголовок без отступа внутри функции", ["// ── B ──"], "внутри")):
    try:
        split.split_page(with_header(hl), MPB)
        ok(False, "%s: SplitError" % what)
    except split.SplitError as e:
        ok(phrase in str(e) and "«B»" in str(e), "%s: SplitError с «внутри» и «B» (%s)" % (what, e))
top = body("A", 600) + ["  // ── B ──"] + body("Bx", 600)
topp = ["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "</style>", "</head>", "<body>",
        "<script>"] + top + ["</script>", "</body>", "</html>", ""]
try:
    split.split_page(topp, MPB)
    ok(False, "заголовок с отступом на верхнем уровне: SplitError")
except split.SplitError as e:
    ok("отступ" in str(e) and "«B»" in str(e), "заголовок с отступом на верхнем уровне: SplitError с «отступ» (%s)" % e)

# повтор имён const/let/class в большом скрипте — отказ; повтор function — нет
def dup_page(decl1, decl2):
    big = body("A", 600) + [decl1] + body("B", 600) + [decl2]
    return ["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "</style>", "</head>", "<body>",
            "<script>"] + big + ["</script>", "</body>", "</html>", ""]


MPD = {"css": "css/app.css", "js": [{"file": "js/boot.js", "from": None}, {"file": "js/b.js", "from": "B"}], "move": []}
for kw in ("const", "let", "class"):
    d1, d2 = ("%s dup = 1;" % kw, "%s dup = 2;" % kw) if kw != "class" else ("class dup {}", "class dup {}")
    try:
        split.split_page(dup_page(d1, d2), MPD)
        ok(False, "повтор %s: SplitError" % kw)
    except split.SplitError as e:
        ok("«dup»" in str(e), "повтор %s: SplitError с «dup» (%s)" % (kw, e))
try:
    split.split_page(dup_page("function dup(){}", "function dup(){}"), MPD)
    ok(True, "повтор function — не отказ")
except split.SplitError as e:
    ok(False, "повтор function — не отказ (%s)" % e)

# карта: move и js проверяются, не KeyError/TypeError
for what, mpx in (("js — не словари", {"css": "c.css", "js": ["js/a.js"]}),
                  ("move без before", {"css": "c.css", "js": [{"file": "a", "from": None}], "move": [{"name": "f", "to": "a"}]}),
                  ("move — не словарь", {"css": "c.css", "js": [{"file": "a", "from": None}], "move": ["f"]}),
                  ("move.name не строка", {"css": "c.css", "js": [{"file": "a", "from": None}],
                                           "move": [{"name": 1, "to": "a", "before": "g"}]})):
    with tmpdir() as td:
        pth = os.path.join(td, "map.json")
        with open(pth, "w", encoding="utf-8") as fh:
            json.dump(mpx, fh)
        try:
            split.load_map(pth)
            ok(False, "load_map: %s: SplitError" % what)
        except split.SplitError as e:
            ok(True, "load_map: %s: SplitError (%s)" % (what, e))
        except Exception as e:  # noqa: BLE001
            ok(False, "load_map: %s: не SplitError, а %s" % (what, type(e).__name__))

# --join: файл прототипа proto-NN/ в группе — отказ
pro = dict(f2)
pro["index.html"] = f2["index.html"].replace('<script src="js/c.js"></script>',
                                             '<script src="js/c.js"></script>\n<script src="proto-11/x.js"></script>')
try:
    split.join_files(pro, M1)
    ok(False, "proto-11/x.js в группе: SplitError")
except split.SplitError as e:
    ok("proto-11/x.js" in str(e) and "основного вида" in str(e), "proto-11/x.js в группе: SplitError (%s)" % e)

# ── метки ?v=: одна функция снятия (split.bare_stamps) знает js/, css/, cards/ ──
st = ('<link rel="stylesheet" href="css/app.css?v=0c1d2e3f">\n<script src="js/b.js?v=1a2f"></script>\n'
      '<script src="cards/vms.camera.js?v=abcdef01"></script>\n<script src="assets/i18n-en.js?v=12"></script>\n'
      '<script src="js/c.js"></script>')
ok(split.bare_stamps(st) == ('<link rel="stylesheet" href="css/app.css">\n<script src="js/b.js"></script>\n'
                             '<script src="cards/vms.camera.js"></script>\n<script src="assets/i18n-en.js?v=12"></script>\n'
                             '<script src="js/c.js"></script>'), "bare_stamps: снимает ?v= у js/, css/, cards/, assets/ не трогает")

# ── карточки cards/ в группе js/: склейка оставляет строку на месте, разрезая встроенный скрипт ──
def with_cards(fs, after, line='<script src="cards/x.js"></script>'):
    out = dict(fs)
    tag = '<script src="%s"></script>' % after
    ok(tag in fs["index.html"], "в наборе есть тег %s" % after)
    out["index.html"] = fs["index.html"].replace(tag, tag + "\n" + line)
    out[line.split('"')[1].split("?")[0]] = "var cardX = 1;\n"
    return out


for what, fs, mpx, after in (("без переносов, между b.js и c.js", files, MP, "js/b.js"),
                             ("перенос h перед asst (первая единица d.js), между c.js и d.js", f3, M2, "js/c.js"),
                             ("два переноса, между b.js и c.js", f4, M3, "js/b.js")):
    cs = with_cards(fs, after)
    try:
        j = split.join_files(cs, mpx)
        jl = j.split("\n")
        k = jl.index('<script src="cards/x.js"></script>')
        ok(jl[k - 1].strip() == "</script>" and jl[k + 1].strip() == "<script>",
           "%s: в склейке </script>, строка cards/, <script>" % what)
        again = split.split_page(jl, mpx)
        ok(all(again.get(p) == cs.get(p) for p in set(cs) - {"cards/x.js"}) and set(again) == set(cs) - {"cards/x.js"},
           "%s: join → split байт в байт" % what)
        ok(split.roundtrip_errors(cs, mpx) is None, "%s: split.roundtrip_errors — круг сходится" % what)
    except split.SplitError as e:
        ok(False, "%s: join → split (%s)" % (what, e))

# метка на cards/ и js/ снимается при сравнении круга
cs = with_cards(files, "js/b.js", '<script src="cards/x.js?v=0badbeef"></script>')
cs["index.html"] = cs["index.html"].replace('src="js/c.js"', 'src="js/c.js?v=12345678"')
ok(split.roundtrip_errors(cs, MP) is None, "метки ?v= на cards/ и js/: круг сходится")
# две карточки подряд и карточка после последнего файла js/
cs = with_cards(files, "js/b.js", '<script src="cards/x.js"></script>\n<script src="cards/y.js"></script>')
cs["cards/y.js"] = "var cardY = 1;\n"
ok(split.roundtrip_errors(cs, MP) is None, "две строки cards/ подряд между файлами js/: круг сходится")
cs = with_cards(files, "js/c.js")
j = split.join_files(cs, MP)
ok(j.split("\n").count("  </script>") == 1 and '<script src="cards/x.js"></script>' in j,
   "cards/ после последнего файла js/ — обычная строка после </script>")
ok(split.roundtrip_errors(cs, MP) is None, "cards/ после последнего файла js/: круг сходится")
# файл после строки cards/ — не первый: строка-проверка учебного режима обязательна
cs = with_cards(files, "js/b.js")
cs["js/c.js"] = cs["js/c.js"].split("\n", 1)[1]
try:
    split.join_files(cs, MP)
    ok(False, "js/c.js после cards/ без строки-проверки: SplitError")
except split.SplitError as e:
    ok("js/c.js" in str(e), "js/c.js после cards/ без строки-проверки: SplitError (%s)" % e)
# в склейке строка cards/ не на границе файлов — отказ разреза
cs = with_cards(files, "js/b.js")
jl = split.join_files(cs, MP).split("\n")
k = jl.index('<script src="cards/x.js"></script>')
moved = jl[:k - 1] + jl[k + 2:k + 5] + jl[k - 1:k + 2] + jl[k + 5:]
try:
    split.split_page(moved, MP)
    ok(False, "cards/ не на границе файлов: SplitError")
except split.SplitError as e:
    ok("cards/x.js" in str(e) and "границ" in str(e), "cards/ не на границе файлов: SplitError (%s)" % e)

# ── --join из командной строки: карта нужна, только если есть блок перенесённых функций ──
SPLIT = os.path.join(ROOT, "tools", "split.py")


def cli(*args):
    r = subprocess.run([sys.executable, SPLIT] + list(args), capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


with tmpdir() as tmp:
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

# ── запись: прежние файлы набора убираются, чужие остаются, ошибка — код 1 без трассировки ──
with tmpdir() as tmp:
    d = os.path.join(tmp, "out")
    os.makedirs(os.path.join(d, "js"))
    for rel in ("js/old.js", "css/app.css", "js/b.js", "keep.txt", "js/readme.md"):
        os.makedirs(os.path.dirname(os.path.join(d, rel)), exist_ok=True)
        with open(os.path.join(d, rel), "w") as fh:
            fh.write("старое")
    split._write(d, files)
    ok(not os.path.exists(os.path.join(d, "js/old.js")), "запись: старый js/old.js, которого нет в наборе, удалён")
    ok(os.path.exists(os.path.join(d, "keep.txt")) and os.path.exists(os.path.join(d, "js/readme.md")), "запись: чужие файлы целы")
    ok(open(os.path.join(d, "js/b.js"), encoding="utf-8").read() == files["js/b.js"], "запись: js/b.js заменён новым")
    ok(not [n for n in os.listdir(tmp) if n.startswith(".split-")], "запись: временный каталог убран")
    bad_out = os.path.join(tmp, "file.txt")
    with open(bad_out, "w") as fh:
        fh.write("x")
    src = os.path.join(tmp, "page.html")
    with open(src, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    mpf = os.path.join(tmp, "map.json")
    with open(mpf, "w", encoding="utf-8") as fh:
        json.dump(MP, fh)
    rc, msg = cli(src, "--out", bad_out, "--map", mpf)
    ok(rc == 1 and "Traceback" not in msg and "запись" in msg, "запись в файл вместо каталога: код 1 без трассировки (%s)" % msg.strip())


# ── набор файлов: join → split должен вернуть те же байты ──
def check_set(d):
    """Читает набор из каталога d (index.html, css/app.css, js/*.js из тегов), склеивает и режет заново
    (split.roundtrip_errors, метки ?v= в index.html снимаются). Возвращает список файлов; при расхождении — SplitError."""
    fs = split.read_set(d)
    mpx = split.load_map(split.DEFAULT_MAP) if d == ROOT else MPSET
    err = split.roundtrip_errors(fs, mpx)
    if err:
        raise split.SplitError(err)
    return sorted(fs)


MPSET = M1
with tmpdir() as tmp:
    split._write(tmp, f2)
    ok(check_set(tmp) == sorted(f2), "набор из split_page: join → split даёт те же байты")
    with open(os.path.join(tmp, "js/b.js"), "a", encoding="utf-8", newline="\n") as fh:
        fh.write("function extra(){ return 9; }\n")
    try:
        check_set(tmp)
        ok(False, "набор с лишней функцией в конце js/b.js: SplitError")
    except split.SplitError as e:
        ok("после блока перенесённых функций код не добавлять" in str(e), "набор с лишней функцией: SplitError с подсказкой")
    split._write(tmp, f2)
    with open(os.path.join(tmp, "index.html"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(f2["index.html"].replace('src="js/b.js"', 'src="js/b.js?v=0123abcd"').replace("app.css", "app.css?v=00ff00ff"))
    try:
        ok(check_set(tmp) == sorted(f2), "набор с метками ?v= в index.html: join → split сходится")
    except split.SplitError as e:
        ok(False, "набор с метками ?v= в index.html: join → split сходится (%s)" % e)

# ── настоящие страницы: index.html и прототипы (во временном каталоге вне репозитория) ──
t0 = time.time()
real = os.path.join(ROOT, "index.html")
real_text = open(real, encoding="utf-8", newline="").read() if os.path.exists(real) else ""
if not real_text:
    ok(False, "index.html не найден")
elif '<script src="js/' in real_text:
    try:
        names = check_set(ROOT)
        ok(True, "index.html разрезан: набор из %d файлов, join → split даёт те же байты (%s)" % (len(names), ", ".join(names[:3]) + ", …"))
    except split.SplitError as e:
        ok(False, "index.html разрезан: join → split (%s)" % e)
else:
    with tmpdir() as tmp:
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
