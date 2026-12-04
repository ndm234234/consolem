#!/usr/bin/env python3
"""Проверка tools/stamp.py и tools/check_set.py на синтетических наборах: метки ?v=, повтор имён
между файлами, список тегов прототипа нового вида, цельная страница.

Запуск из корня репозитория, после правки stamp.py или check_set.py:
  python3 tools/check_check_set.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import contextlib
import io
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import check_set  # noqa: E402
import proto  # noqa: E402
import split  # noqa: E402
import stamp  # noqa: E402
import testcopy  # noqa: E402

TMP = os.environ.get("CONSOLEM_TMP") or None
GIT_ENV = dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0="*")
failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def put(d, rel, text):
    p = os.path.join(d, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def get(d, rel):
    with open(os.path.join(d, rel), encoding="utf-8", newline="") as f:
        return f.read()


HTML = ('<!DOCTYPE html>\n<html><head>\n<link rel="stylesheet" href="css/app.css">\n</head><body>\n'
        '<script src="api/x.js"></script>\n<script src="js/a.js"></script>\n<script src="js/b.js"></script>\n</body></html>\n')
A = "function f(){ return 1; }\nconst A = 1;\n"
B = "function g(){ return 2; }\nconst B = 2;\n"


def make(d, html=HTML, a=A, b=B):
    put(d, "index.html", html)
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "js/a.js", a)
    put(d, "js/b.js", b)
    put(d, "api/x.js", "var x = 1;\n")


def run(d, name="index.html", **kw):
    """check_set.main на странице d/name: (код, вывод). Опоры карты и склейка — не предмет этих тестов, выключены."""
    out = io.StringIO()
    kw.setdefault("roundtrip", False)
    kw.setdefault("outline", False)
    with contextlib.redirect_stdout(out):
        code = check_set.main(os.path.join(d, name), **kw)
    return code, out.getvalue()


def tmpdir():
    return tempfile.TemporaryDirectory(prefix="check-set-", dir=TMP)


# ── метки: stamp.py пишет, check_set принимает ──
with tmpdir() as d:
    make(d)
    c, out = run(d)
    ok(c == 1 and "stamp.py" in out, "метки не стоят: отказ с подсказкой python3 tools/stamp.py (код %d)" % c)
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html"), "--check"], capture_output=True, text=True)
    ok(rc.returncode == 1 and "js/a.js" in rc.stdout, "stamp.py --check: код 1 и список устаревших")
    before = get(d, "index.html")
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    html = get(d, "index.html")
    ok(rc.returncode == 0 and html != before, "stamp.py пишет метки")
    ok('<script src="api/x.js"></script>' in html and 'href="css/app.css?v=' in html and 'src="js/a.js?v=' in html,
       "метки на css/js, api/ без метки; остальное в строке цело")
    c, out = run(d)
    ok(c == 0, "свежие метки: код 0 (%s)" % out.strip())
    ok(stamp.stale(os.path.join(d, "index.html")) == [], "stamp.stale пуст при свежих метках")
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    ok(get(d, "index.html") == html, "повторный stamp.py ничего не меняет")
    put(d, "js/a.js", A + "// правка\n")
    c, out = run(d)
    ok(c == 1 and "js/a.js" in out and "python3 tools/stamp.py" in out, "правка файла без stamp.py: код 1, имя файла и подсказка")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    ok(run(d)[0] == 0, "после stamp.py снова код 0")

# ── конфликт меток после rebase: stamp.py снимает, если стороны равны без ?v=; иначе отказ ──
def conflict(ours, theirs, base=None):
    lines = ["<<<<<<< HEAD"] + ours + (["||||||| base"] + base if base is not None else []) + ["======="] + theirs + [">>>>>>> 1a2b3c4 (Карточка)"]
    return "\n".join(lines) + "\n"


TAG_A, TAG_B = '<script src="js/a.js', '<script src="js/b.js'
with tmpdir() as d:
    make(d)
    for what, mid in (("обычный", conflict([TAG_A + '?v=11111111"></script>', TAG_B + '?v=22222222"></script>'],
                                            [TAG_A + '?v=33333333"></script>', TAG_B + '?v=44444444"></script>'])),
                      ("diff3", conflict([TAG_A + '?v=11111111"></script>'], [TAG_A + '"></script>'],
                                         [TAG_A + '?v=55555555"></script>']) + TAG_B + '"></script>\n')):
        html = HTML.replace(TAG_A + '"></script>\n' + TAG_B + '"></script>\n', mid)
        ok(html != HTML, "%s конфликт собран в index.html" % what)
        put(d, "index.html", html)
        c, out = run(d)
        ok(c == 1 and "маркеры конфликта" in out and "stamp.py" in out, "check_set: маркеры конфликта (%s) — прямой отказ (%s)" % (what, out.strip()))
        ok(out.count("\n") <= 3, "check_set: при маркерах — только этот отказ, без прочих проверок (%s)" % out.strip())
        rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
        got = get(d, "index.html")
        ok(rc.returncode == 0 and "<<<<<<<" not in got and "=======" not in got and ">>>>>>>" not in got,
           "stamp.py: конфликт только в метках (%s) снят (%s)" % (what, rc.stdout.strip()))
        ok(stamp.stale(os.path.join(d, "index.html")) == [] and split.bare_stamps(got) == HTML,
           "stamp.py: после снятия конфликта (%s) метки свежие, остальной текст как без конфликта" % what)
    bad = HTML.replace(TAG_A + '"></script>\n', conflict([TAG_A + '?v=11111111"></script>'],
                                                          [TAG_A + '?v=22222222"></script>', '<script src="js/c.js"></script>']))
    put(d, "index.html", bad)
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    ok(rc.returncode == 1 and "не только в метках" in rc.stdout and get(d, "index.html") == bad,
       "stamp.py: конфликт не только в метках — отказ, код 1, файл не изменён (%s)" % rc.stdout.strip())
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html"), "--check"], capture_output=True, text=True)
    ok(rc.returncode == 1 and "маркеры конфликта" in rc.stdout, "stamp.py --check: маркеры конфликта — код 1 (%s)" % rc.stdout.strip())

# ── повтор имён между файлами ──
with tmpdir() as d:
    make(d, b=B + "const A = 3;\n")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    c, out = run(d)
    ok(c == 1 and "A" in out and "js/a.js" in out and "js/b.js" in out, "const A в двух файлах: код 1 с именами файлов")
    make(d, b=B + "function f(){ return 5; }\n")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    c, out = run(d)
    ok(c == 1 and "function" in out and "js/a.js" in out and "js/b.js" in out, "function f в двух файлах: код 1 (молча побеждает последний)")
    make(d, html=HTML.replace('<script src="js/b.js">', '<script src="js/a.js"></script>\n<script src="js/b.js">'))
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    c, out = run(d)
    ok(c == 0, "один файл, поставленный в теги дважды, повтором имён не считается (%s)" % out.strip())

# ── var / function / const: правила классических скриптов ──
def dup(decl_a, decl_b):
    with tmpdir() as d:
        make(d, a="%s\n" % decl_a, b="%s\n" % decl_b)
        subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
        return run(d)


c, out = dup("var x = 1;", "var x = 2;")
ok(c == 0, "var x в двух файлах: не отказ (%s)" % out.strip())
c, out = dup("var x = 1;", "const x = 2;")
ok(c == 1 and "SyntaxError" in out, "var + const: SyntaxError при загрузке")
c, out = dup("let x = 1;", "let x = 2;")
ok(c == 1 and "SyntaxError" in out, "let + let: SyntaxError при загрузке")
c, out = dup("class K {}", "var K = 2;")
ok(c == 1 and "SyntaxError" in out, "class + var: SyntaxError при загрузке")
c, out = dup("function f(){}", "function f(){}")
ok(c == 1 and "побеждает последняя" in out and "SyntaxError" not in out, "function + function: побеждает последняя")
c, out = dup("var f = 1;", "function f(){}")
ok(c == 1 and "побеждает последняя" in out and "SyntaxError" not in out, "var + function: побеждает последняя")
c, out = dup("function f(){}", "var f = 1;")
ok(c == 1 and "побеждает последняя" in out, "function + var: побеждает последняя")

# ── нет файлов: сообщение и код 1 без трассировки ──
with tmpdir() as d:
    make(d)
    put(d, "index_07_x.html", HTML.replace("js/a.js", "proto-7/js/a.js"))
    os.remove(os.path.join(d, "index.html"))
    put(d, "proto-7/js/a.js", A)
    c, out = run(d, "index_07_x.html")
    ok(c == 1 and "Ошибка" in out, "прототип без index.html: «Ошибка», код 1 (%s)" % out.strip())
    rc = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    ok(rc.returncode == 1 and "Ошибка" in rc.stdout and "Traceback" not in rc.stderr, "stamp.py: страницы нет — «Ошибка», код 1 без трассировки")

# ── прототип нового вида ──
PROTO = HTML.replace("js/a.js", "proto-5/js/a.js")
with tmpdir() as d:
    make(d)
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    put(d, "index_05_test.html", PROTO)
    put(d, "proto-5/js/a.js", A + "// прототип\n")
    c, out = run(d, "index_05_test.html")
    ok(c == 0, "прототип без меток, теги = теги index.html с заменой на proto-5/…: код 0 (%s)" % out.strip())
    exp = proto.expected_tags(PROTO, HTML)
    ok(exp == [("css", "css/app.css"), ("js", "proto-5/js/a.js"), ("js", "js/b.js")], "proto.expected_tags: замена только у файла, который есть в прототипе (%s)" % exp)
    put(d, "index_05_test.html", PROTO.replace('<script src="js/b.js"></script>\n', ""))
    c, out = run(d, "index_05_test.html")
    ok(c == 1 and "js/b.js" in out and "proto.py sync 5" in out, "прототип без тега из index.html: код 1, имя тега и подсказка proto.py sync")
    put(d, "index_05_test.html", PROTO.replace("proto-5/js/a.js", "js/a.js"))
    c2, _ = run(d, "index_05_test.html")
    ok(c2 == 0, "прототип с теми же тегами, что у index.html: код 0")

# ── цельные страницы ──
with tmpdir() as d:
    put(d, "index.html", "<!DOCTYPE html><html><body><script>function f(){}\nconst A=1;</script></body></html>\n")
    c, out = run(d)
    ok(c == 0, "цельная страница: код 0 (%s)" % out.strip())
    put(d, "index_01_old.html", "<!DOCTYPE html><html><body><script>function f(){}</script></body></html>\n")
    ok(run(d, "index_01_old.html")[0] == 0, "цельный прототип: проверка списка тегов пропущена, код 0")

# ── опоры карты: на цельной странице outline.py --check, как раньше ──
with tmpdir() as d:
    put(d, "index.html", "<!DOCTYPE html><html><body><script>function f(){}</script></body></html>\n")
    c, out = run(d, outline=True)
    ok(c == 1, "index.html без опор карты: код 1 (%s)" % out.strip().splitlines()[-1])
    put(d, "index_09_x.html", "<!DOCTYPE html><html><body><script>function f(){}</script></body></html>\n")
    c, out = run(d, "index_09_x.html", outline=True)
    ok(c == 0 and "предупреждение" in out, "прототип без опор карты: предупреждение, код 0")

# ── разрезанная копия настоящего index.html (testcopy: цельный режется, разрезанный берётся как есть) ──
STAMP = lambda d: subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")],
                                 capture_output=True, text=True)
with tmpdir() as d:
    try:
        testcopy.write_set(d)
        ok(True, "набор index.html во временном каталоге")
    except (split.SplitError, OSError) as e:
        ok(False, "набор index.html во временном каталоге (%s)" % e)
        d = None
    if d:
        c, out = run(d, roundtrip=True, outline=True)
        ok(c == 1 and "stamp.py" in out, "разрез без меток: отказ по меткам")
        STAMP(d)
        c, out = run(d, roundtrip=True, outline=True)
        ok(c == 0, "разрез с метками: метки, имена, опоры карты, join → split — код 0 (%s)" % out.strip()[-300:])
        good = get(d, "index.html")
        # карточка cards/ между js/queue.js и js/start.js, с меткой: круг сходится
        q = [ln for ln in good.split("\n") if 'src="js/queue.js' in ln]
        ok(len(q) == 1, "в наборе есть тег js/queue.js")
        put(d, "cards/zz-card.js", "function zzCardOnly(){ return 1; }\n")
        put(d, "index.html", good.replace(q[0] + "\n", q[0] + "\n" + q[0].split("<")[0] + '<script src="cards/zz-card.js"></script>\n', 1))
        STAMP(d)
        ok('src="cards/zz-card.js?v=' in get(d, "index.html"), "stamp.py ставит метку на cards/")
        ok(check_set.roundtrip_errors(os.path.join(d, "index.html")) == [],
           "cards/ между js/queue.js и js/start.js с меткой: join → split сходится (%s)"
           % check_set.roundtrip_errors(os.path.join(d, "index.html")))
        put(d, "index.html", good)
        os.remove(os.path.join(d, "cards/zz-card.js"))
        # новый файл js/ без строки в split_map.json — понятное сообщение
        put(d, "js/zz-nomap.js", "function zzNoMap(){}\n")
        put(d, "index.html", good.replace(q[0] + "\n", q[0] + "\n" + q[0].split("<")[0] + '<script src="js/zz-nomap.js"></script>\n', 1))
        STAMP(d)
        err = check_set.roundtrip_errors(os.path.join(d, "index.html"))
        ok(len(err) == 1 and "нет строки в tools/split_map.json для js/zz-nomap.js" in err[0],
           "файл js/ без строки в карте: «нет строки в tools/split_map.json» (%s)" % err)
        put(d, "index.html", good)
        os.remove(os.path.join(d, "js/zz-nomap.js"))
        moved = [f for f in sorted(os.listdir(os.path.join(d, "js"))) if split.MOVED_HEAD in get(d, "js/" + f).split("\n")]
        ok(bool(moved), "в разрезе есть файл с блоком перенесённых функций (%s)" % moved)
        put(d, "js/" + moved[-1], get(d, "js/" + moved[-1]) + "\nfunction extraAtEnd(){}\n")
        STAMP(d)
        c, out = run(d, roundtrip=True, outline=False)
        ok(c == 1 and "join → split" in out, "правка, ломающая join → split: код 1 (%s)" % out.strip()[-200:])

# ── --help: справка и код 0, а не имя страницы или сборка ──
import ast  # noqa: E402
for tool_name in ("stamp.py", "check_set.py", "check_cards.py", "page_set.py", "build_webui.py"):
    src = os.path.join(ROOT, "tools", tool_name)
    with open(src, encoding="utf-8") as fh:
        doc = ast.get_docstring(ast.parse(fh.read())) or ""
    for flag in ("--help", "-h"):
        with tmpdir() as d:
            rc = subprocess.run([sys.executable, src, flag], capture_output=True, text=True, cwd=d, timeout=60,
                                env=dict(os.environ, CONSOLEM_HELP_PROBE=d))
            ok(rc.returncode == 0 and doc.split("\n")[0] in rc.stdout and "Ошибка" not in rc.stdout + rc.stderr
               and "Собрано в" not in rc.stdout and "Traceback" not in rc.stderr and not os.listdir(d),
               "%s %s: справка (первая строка docstring), код 0, ничего не сделано (код %d)" % (tool_name, flag, rc.returncode))

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
