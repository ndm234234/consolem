#!/usr/bin/env python3
"""Страница как набор файлов: HTML и её код — локальные <script src> и <link rel="stylesheet" href>
с путём в js/, css/, cards/ или proto-<число>/ (по порядку тегов). api/, assets/, tests/ — общие
файлы, не код страницы. Метка ?v=… в пути не входит.

Один модуль для всех инструментов, которым нужно прочитать страницу: outline.py, check_set.py,
check_api.py, build_webui.py, check_cards.py, proto.py. Цельная страница (один встроенный <script>)
— набор из одного HTML: sources отдаёт только его.

  code_tags(html)   — [(вид, путь)] по порядку тегов; вид «js» или «css»
  sources(page)     — [(путь от каталога страницы, текст)]: HTML, затем файлы кода
  is_split(page)    — у страницы есть теги кода
  page_text(page)   — склейка sources через перевод строки
  top_names(path, text) — [(имя, вид, строка)] верхнего уровня JS-файла
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import outline  # noqa: E402

# Путь кода страницы: js/, css/, cards/ или proto-<число>/
CODE_PATH = r"(?:js|css|cards|proto-\d+)/[^\"'?#>\s]+"
COMMENT_RE = re.compile(r"<!--.*?-->", re.S)
TAG_RE = re.compile(r"<(script|link)\b([^>]*)>", re.I)
SRC_RE = re.compile(r"""\bsrc\s*=\s*["'](%s)(?:\?[^"']*)?["']""" % CODE_PATH, re.I)
HREF_RE = re.compile(r"""\bhref\s*=\s*["'](%s)(?:\?[^"']*)?["']""" % CODE_PATH, re.I)
STYLESHEET_RE = re.compile(r"""\brel\s*=\s*["']stylesheet["']""", re.I)
KIND_RE = re.compile(r"(?:export\s+)?(?:async\s+)?(function|const|let|var|class)\b")


class PageSetError(Exception):
    pass


def code_tags(html):
    """(вид, путь) тегов кода страницы по порядку; вид — «js» или «css», путь без ?v=."""
    out = []
    for m in TAG_RE.finditer(COMMENT_RE.sub("", html)):
        tag, attrs = m.group(1).lower(), m.group(2)
        if tag == "script":
            s = SRC_RE.search(attrs)
            if s:
                out.append(("js", s.group(1)))
        elif STYLESHEET_RE.search(attrs):
            h = HREF_RE.search(attrs)
            if h:
                out.append(("css", h.group(1)))
    return out


def _read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as e:
        raise PageSetError("не прочитать %s: %s" % (path, e))


def sources(page):
    """[(путь от каталога страницы, текст)]: сначала HTML, затем файлы кода по порядку тегов."""
    html = _read(page)
    base = os.path.dirname(os.path.abspath(page))
    out = [(os.path.basename(page), html)]
    for _, rel in code_tags(html):
        full = os.path.join(base, rel)
        if not os.path.isfile(full):
            raise PageSetError("тег страницы %s указывает на файл %s, а его нет" % (os.path.basename(page), rel))
        out.append((rel, _read(full)))
    return out


def is_split(page):
    """У страницы есть теги кода."""
    return bool(code_tags(_read(page)))


def page_text(page):
    return "\n".join(t for _, t in sources(page))


def top_names(path, text):
    """(имя, вид, строка с 1) единиц верхнего уровня: function, const, let, var, class."""
    mp = outline.Map(path, text.replace("\r\n", "\n").split("\n"))
    out = []
    for a, _, name in mp.units:
        if not name:
            continue
        m = KIND_RE.match(mp.lines[a - 1].strip())
        out.append((name, m.group(1) if m else "", a))
    return out


if __name__ == "__main__":
    for p in sys.argv[1:]:
        for rel, t in sources(p):
            print("%s: %d строк" % (rel, t.count("\n") + 1))
