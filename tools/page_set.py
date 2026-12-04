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


IDENT = r"[\w$]+"
HEAD_RE = re.compile(r"\s*(?:export\s+)?(?:(?:async\s+)?(function)\b\s*\*?\s*(%s)|(class)\s+(%s)|(const|let|var)\b)" % (IDENT, IDENT))


def _mask(text):
    """Копия текста той же длины: строки, шаблоны, комментарии и регулярные выражения заменены
    пробелами (переводы строк остаются). Остаётся только код, где скобки и запятые настоящие."""
    out, n, i, depth, stack = list(text), len(text), 0, 0, []

    def blank(a, b):
        for k in range(a, min(b, n)):
            if out[k] != "\n":
                out[k] = " "

    while i < n:
        m = outline.TOK.search(text, i)
        if not m:
            break
        t, j = m.group(0), m.start()
        if t == "//":
            k = text.find("\n", j)
            k = n if k < 0 else k
            blank(j, k)
            i = k
        elif t == "/*":
            k = text.find("*/", j + 2)
            k = n if k < 0 else k + 2
            blank(j, k)
            i = k
        elif t in "'\"":
            s = outline.STR[t].match(text, j)
            k = s.end() if s else (text.find("\n", j) if text.find("\n", j) >= 0 else n)
            blank(j, k)
            i = k
        elif t == "`":
            i = j + 1
            while i < n:
                q = outline.TMPL_STOP.search(text, i)
                if not q:
                    i = n
                    break
                if q.group(0) == "`":
                    i = q.end()
                    break
                if q.group(0) == "\\":
                    i = q.end() + 1
                elif q.group(0) == "${":
                    # код внутри ${…} тоже маскируем: имена объявлений в нём не нужны
                    d, i = 1, q.end()
                    while i < n and d:
                        d += {"{": 1, "}": -1}.get(text[i], 0)
                        i += 1
                else:
                    i = q.end()
            blank(j, i)
        elif t == "/":
            p = j - 1
            while p >= 0 and text[p] in " \t":
                p -= 1
            prev = text[p] if p >= 0 else "\n"
            w = outline.WORD_END.search(text, max(0, p - 12), p + 1) if p >= 0 else None
            r = outline.RE_BODY.match(text, j + 1) if (prev in outline.REGEX_PREV or (w and w.group(0) in outline.REGEX_WORDS)) else None
            if r:
                blank(j, r.end())
                i = r.end()
            else:
                i = j + 1
        else:
            i = j + len(t)
    return "".join(out)


def _split(s, seps):
    """Куски строки s по знакам из seps на глубине 0: [(начало, конец)]."""
    parts, d, a = [], 0, 0
    for k, c in enumerate(s):
        if c in "{([":
            d += 1
        elif c in "})]":
            d -= 1
        elif d == 0 and c in seps:
            parts.append((a, k))
            a = k + 1
    parts.append((a, len(s)))
    return parts


def _find0(s, pred):
    """Первая позиция на глубине 0, где pred(s, k) истинно, или -1."""
    d = 0
    for k, c in enumerate(s):
        if c in "{([":
            d += 1
        elif c in "})]":
            d -= 1
        elif d == 0 and pred(s, k):
            return k
    return -1


def _pattern_names(s, base):
    """Имена в шаблоне объявления s (имя, {…}, […]): [(имя, смещение)]. «{a:b}» даёт b,
    значения по умолчанию и «...rest» учтены."""
    lead = len(s) - len(s.lstrip())
    t = s.strip()
    base += lead
    if not t:
        return []
    if t[0] in "{[" and t[-1] in "}]":
        inner, out = t[1:-1], []
        for a, b in _split(inner, ","):
            item = inner[a:b]
            if t[0] == "{":
                c = _find0(item, lambda x, k: x[k] == ":")
                if c >= 0:
                    a, item = a + c + 1, item[c + 1:]
            eq = _find0(item, lambda x, k: x[k] == "=" and x[k + 1:k + 2] not in ("=", ">"))
            if eq >= 0:
                item = item[:eq]
            ls = len(item) - len(item.lstrip())
            if item.lstrip().startswith("..."):
                a, item = a + ls + 3, item.lstrip()[3:]
            out += _pattern_names(item, base + 1 + a)
        return out
    m = re.match(IDENT, t)
    return [(m.group(0), base)] if m else []


def top_names(path, text):
    """(имя, вид, строка с 1) всех имён верхнего уровня: function, const, let, var, class.
    Составные объявления («const a=1,b=2», «let c,d»), деструктуризация («const {e,f}=o»,
    «{a:b}» даёт b) и несколько операторов в одной строке дают каждое имя со своей строкой."""
    mp = outline.Map(path, text.replace("\r\n", "\n").split("\n"))
    out = []
    for a, b, _ in mp.units:  # имя единицы у карты одно (и нет у «const {a}=o») — разбираем объявление сами
        raw = "\n".join(mp.lines[a - 1:b])
        code = _mask(raw)
        # операторы на глубине 0: по «;» и после закрывающей «}» функции или класса
        st = 0
        while st < len(code):
            m = HEAD_RE.match(code, st)
            end = None
            if m and m.group(5):
                # объявление переменных: до «;» на глубине 0
                parts = _split(code[st:], ";")
                end = st + parts[0][1]
                body0 = m.end()
                for x, y in _split(code[body0:end], ","):
                    decl = code[body0 + x:body0 + y]
                    eq = _find0(decl, lambda s, k: s[k] == "=" and s[k + 1:k + 2] not in ("=", ">") and s[k - 1:k] not in ("!", "<", ">", "="))
                    pat = decl if eq < 0 else decl[:eq]
                    for nm, off in _pattern_names(pat, body0 + x):
                        out.append((nm, m.group(5), a + code.count("\n", 0, off)))
            elif m:
                kind, nm = ("function", m.group(2)) if m.group(1) else ("class", m.group(4))
                out.append((nm, kind, a + code.count("\n", 0, m.start(2) if m.group(1) else m.start(4))))
                k = m.end()
                if m.group(1):  # параметры «(…{a}…)» пропускаем
                    k = code.find("(", k)
                    d = 0
                    while 0 <= k < len(code):
                        d += {"(": 1, ")": -1}.get(code[k], 0)
                        k += 1
                        if d == 0:
                            break
                k = code.find("{", k) if k >= 0 else -1
                d = 0
                end = len(code)
                while k >= 0 and k < len(code):
                    d += {"{": 1, "}": -1}.get(code[k], 0)
                    k += 1
                    if d == 0:
                        end = k
                        break
            else:
                end = st + _split(code[st:], ";")[0][1]
            st = end + 1
            while st < len(code) and code[st] in " \t;\n":
                st += 1
    return out


if __name__ == "__main__":
    if any(a in ("-h", "--help") for a in sys.argv[1:]):
        print(__doc__.strip())
        sys.exit(0)
    for p in sys.argv[1:]:
        for rel, t in sources(p):
            print("%s: %d строк" % (rel, t.count("\n") + 1))
