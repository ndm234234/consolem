#!/usr/bin/env python3
"""Проверка tools/page_set.py: страница как набор файлов (HTML и её js/, css/, cards/, proto-NN/).

Строит синтетический набор во временном каталоге и сверяет code_tags, sources, is_split, page_text,
top_names; проверяет отказ при тегах на несуществующие файлы и цельный текст index.html ветки (сам файл
или склейка набора — tools/testcopy.py).

Запуск из корня репозитория:
  python3 tools/check_page_set.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import page_set  # noqa: E402
import testcopy  # noqa: E402

failed = 0


def ok(cond, what):
    global failed
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def put(base, rel, text):
    p = os.path.join(base, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    return p


HTML = """<!DOCTYPE html>
<html><head>
<link rel="stylesheet" href="css/b.css?v=0123abcd">
<link rel="stylesheet" href="assets/z.css">
<!-- <script src="js/hidden.js"></script> -->
</head><body>
<script src="api/x.js"></script>
<script src="assets/y.js"></script>
<script src="js/a.js?v=deadbeef"></script>
<script src="cards/c.js"></script>
<script src="proto-12/p.js"></script>
</body></html>
"""

tmp_root = os.environ.get("CONSOLEM_TMP") or None
base = tempfile.mkdtemp(prefix="check_page_set_", dir=tmp_root)
try:
    page = put(base, "index.html", HTML)
    exp = [("css", "css/b.css"), ("js", "js/a.js"), ("js", "cards/c.js"), ("js", "proto-12/p.js")]
    ok(page_set.code_tags(HTML) == exp, "code_tags: только код страницы, по порядку тегов, без ?v= и закомментированных")
    ok(page_set.code_tags("<script>let a;</script>") == [], "code_tags: встроенный скрипт — не тег кода")
    ok(page_set.code_tags('<script defer src="js/q.js"></script>\n<link href="css/q.css" rel="stylesheet">')
       == [("js", "js/q.js"), ("css", "css/q.css")], "code_tags: любой порядок атрибутов")
    ok(page_set.is_split(page), "is_split: теги есть")
    try:
        page_set.sources(page)
        ok(False, "sources: тег на несуществующий файл — отказ")
    except page_set.PageSetError as e:
        ok("css/b.css" in str(e), "sources: тег на несуществующий файл — PageSetError с путём (%s)" % e)
    put(base, "css/b.css", "a{}")
    put(base, "js/a.js", "function f(){}\n")
    put(base, "cards/c.js", "const C=1;\n")
    put(base, "proto-12/p.js", "let p;\n")
    src = page_set.sources(page)
    ok([p for p, _ in src] == ["index.html", "css/b.css", "js/a.js", "cards/c.js", "proto-12/p.js"],
       "sources: HTML, затем файлы кода по порядку тегов")
    ok(src[0][1] == HTML and src[2][1] == "function f(){}\n", "sources: тексты файлов")
    ok(page_set.page_text(page) == "\n".join(t for _, t in src), "page_text: склейка через перевод строки")

    # Только API-файлы и assets — не разрезанная страница
    one = put(base, "one.html", "<script src=\"api/x.js\"></script>\n<script>let a;</script>\n")
    ok(not page_set.is_split(one), "is_split: api/ и assets/ — не код страницы")
    ok(page_set.sources(one) == [("one.html", "<script src=\"api/x.js\"></script>\n<script>let a;</script>\n")],
       "sources: цельная страница — только HTML")

    # Теги есть, каталога с файлами нет
    gone = put(base, "sub/gone.html", '<script src="js/none.js"></script>\n')
    try:
        page_set.sources(gone)
        ok(False, "пустой набор: теги есть, файлов нет — отказ")
    except page_set.PageSetError:
        ok(True, "пустой набор: теги есть, файлов нет — отказ")

    # Пути берутся от каталога страницы
    put(base, "sub/js/none.js", "var z;\n")
    ok([p for p, _ in page_set.sources(gone)] == ["gone.html", "js/none.js"], "sources: пути от каталога страницы")

    tn = page_set.top_names("x.js", "function f(){}\nconst A=1,B=2;\nlet c;\n")
    ok(tn == [("f", "function", 1), ("A", "const", 2), ("B", "const", 2), ("c", "let", 3)], "top_names: f, A, B, c (%s)" % tn)
    tn = page_set.top_names("y.js", "var v=1;\nclass K{\n}\nasync function g(){}\n")
    ok(tn == [("v", "var", 1), ("K", "class", 2), ("g", "function", 4)], "top_names: var, class, async function (%s)" % tn)
    tn = page_set.top_names("z.js", "const A=1,B=2;let c,d;const {e,f}=o;\nconst g=f(1,2),h=[3,4];\n")
    ok([n for n, _, _ in tn] == ["A", "B", "c", "d", "e", "f", "g", "h"], "top_names: составные и деструктуризация, без ложных имён из значений (%s)" % tn)
    ok(all(ln == 1 for n, _, ln in tn[:6]) and tn[6][2] == 2 and tn[7][2] == 2, "top_names: у каждого имени своя строка")
    tn = page_set.top_names("w.js", "var q=1; var r=2;\nconst [x,y]=z, {a:b,c:{d},k=5,...m}=o;\nlet s=`a,${1}`,t='u,v';\nfunction fn({p,q}){}\nlet after;\n")
    ok(tn == [("q", "var", 1), ("r", "var", 1), ("x", "const", 2), ("y", "const", 2), ("b", "const", 2), ("d", "const", 2),
              ("k", "const", 2), ("m", "const", 2), ("s", "let", 3), ("t", "let", 3), ("fn", "function", 4), ("after", "let", 5)],
       "top_names: два оператора в строке, [x,y], переименование, вложенность, по умолчанию, rest, строки с запятыми (%s)" % tn)

    # Цельная страница — цельный текст index.html ветки (сам файл или склейка набора, tools/testcopy.py):
    # index.html ветки бывает и цельным, и разрезанным
    if os.path.exists(os.path.join(ROOT, "index.html")):
        idx = put(base, "whole/index.html", testcopy.whole_text())
        ok(not page_set.is_split(idx), "цельный index.html: is_split ложно")
        s = page_set.sources(idx)
        ok(len(s) == 1 and s[0][0] == "index.html", "цельный index.html: sources — только HTML")
        ok(page_set.page_text(idx) == s[0][1], "цельный index.html: page_text — сам HTML")
finally:
    shutil.rmtree(base, ignore_errors=True)

print("итог: %s" % ("всё ok" if not failed else "провалено: %d" % failed))
sys.exit(1 if failed else 0)
