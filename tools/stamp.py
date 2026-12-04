#!/usr/bin/env python3
"""Метки ?v= в index.html: на каждом локальном <script src> и <link rel="stylesheet" href> с путём в
js/, css/ или cards/ — первые 8 знаков sha256 байт файла. Новый index.html просит новые адреса, и
браузер не берёт старый код из кэша. У прототипов меток нет: инструмент ничего не делает.

  python3 tools/stamp.py [СТРАНИЦА]          записать метки (по умолчанию index.html)
  python3 tools/stamp.py [СТРАНИЦА] --check  только проверить: код 1 и список устаревших

Правят только метки: остальное в строке остаётся как было. Файлы api/, assets/ — без метки.
"""
import hashlib
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_set  # noqa: E402

# Метки ставят на файлы страницы, а не прототипа: proto-NN/ — только у прототипов
STAMPED = re.compile(r"(?:js|css|cards)/")
ATTR_RE = {"script": re.compile(r"""(\bsrc\s*=\s*["'])(%s)(?:\?[^"']*)?(["'])""" % page_set.CODE_PATH, re.I),
           "link": re.compile(r"""(\bhref\s*=\s*["'])(%s)(?:\?[^"']*)?(["'])""" % page_set.CODE_PATH, re.I)}


def is_main(page):
    return os.path.basename(page) == "index.html"


def file_hash(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:8]


def stamped(page):
    """(новый текст страницы, [(путь, было, стало)]) — было None, если метки не было."""
    try:
        with open(page, encoding="utf-8", newline="") as f:
            html = f.read()
    except (OSError, UnicodeDecodeError) as e:
        raise page_set.PageSetError("не прочитать %s: %s" % (page, e))
    base = os.path.dirname(os.path.abspath(page))
    comments = [m.span() for m in page_set.COMMENT_RE.finditer(html)]
    changes = []

    def tag(m):
        if any(a <= m.start() < b for a, b in comments):
            return m.group(0)
        name, attrs = m.group(1).lower(), m.group(2)
        if name == "link" and not page_set.STYLESHEET_RE.search(attrs):
            return m.group(0)
        am = ATTR_RE[name].search(attrs)
        if not am or not STAMPED.match(am.group(2)):
            return m.group(0)
        rel = am.group(2)
        full = os.path.join(base, rel)
        if not os.path.isfile(full):
            raise page_set.PageSetError("тег страницы %s указывает на файл %s, а его нет" % (os.path.basename(page), rel))
        new = "%s?v=%s" % (rel, file_hash(full))
        old = re.search(r"\?v=([^\"']*)", am.group(0))
        if (old.group(1) if old else None) != new.split("=")[1]:
            changes.append((rel, old.group(1) if old else None, new.split("=")[1]))
        attrs2 = attrs[:am.start()] + am.group(1) + new + am.group(3) + attrs[am.end():]
        return "<%s%s>" % (m.group(1), attrs2)

    return page_set.TAG_RE.sub(tag, html), changes


def stale(page):
    """[(путь, метка в странице или None, верная)] — только у index.html; у прототипа пусто."""
    return stamped(page)[1] if is_main(page) else []


def main(argv):
    check = "--check" in argv
    args = [a for a in argv if a != "--check"]
    page = args[0] if args else "index.html"
    try:
        if not is_main(page):
            print("%s — прототип: метки ?v= стоят только в index.html, ничего не делаю" % os.path.basename(page))
            return 0
        text, changes = stamped(page)
        if check:
            for rel, old, new in changes:
                print("устарела метка %s: %s, нужна %s" % (rel, old or "нет", new))
            if changes:
                print("python3 tools/stamp.py — переписать метки")
            return 1 if changes else 0
        if changes:
            with open(page, "w", encoding="utf-8", newline="") as f:
                f.write(text)
        print("метки: изменено %d" % len(changes) if changes else "метки свежие")
    except page_set.PageSetError as e:
        print("Ошибка: %s" % e)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
