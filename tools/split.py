#!/usr/bin/env python3
"""Разрез страницы на css/app.css и js/*.js по карте и склейка обратно.

  python3 tools/split.py СТРАНИЦА --out КАТАЛОГ [--map ПУТЬ]   — разрезать
  python3 tools/split.py --join КАТАЛОГ --out ФАЙЛ              — склеить обратно в цельную страницу

Режет блок <style> и большой (больше 1000 строк) встроенный <script> по заголовкам разделов
«// ── Заголовок ──»; малые встроенные скрипты остаются в HTML. Самопроверка
join(split(x)) == x выполняется до записи: при расхождении или устаревшей карте — SplitError,
код выхода 1, ничего не записано.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import outline  # noqa: E402

DEFAULT_MAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "split_map.json")
BIG_SCRIPT = 1000  # строк: больший встроенный скрипт режется, меньшие остаются в HTML
GUARD = 'if(document.getElementById("learnRefused"))throw new Error("Учебный режим: показ не запущен");'
LINK_RE = re.compile(r'^(\s*)<link rel="stylesheet" href="(css/[^"?]+)(?:\?v=[0-9a-fA-F]+)?">$')
SCRIPT_RE = re.compile(r'^(\s*)<script src="(js/[^"?]+)(?:\?v=[0-9a-fA-F]+)?"></script>$')


class SplitError(Exception):
    pass


def load_map(path):
    try:
        with open(path, encoding="utf-8") as f:
            mp = json.load(f)
    except (OSError, ValueError) as e:
        raise SplitError("карта %s не читается: %s" % (path, e))
    if not isinstance(mp.get("css"), str) or not mp.get("js"):
        raise SplitError("в карте %s нужны ключи css (путь) и js (список файлов)" % path)
    mp.setdefault("move", [])
    for k, e in enumerate(mp["js"]):
        if "file" not in e or "from" not in e:
            raise SplitError("в карте %s у файла №%d нет file или from" % (path, k + 1))
    if mp["js"][0]["from"] is not None:
        raise SplitError("в карте %s у первого файла from должен быть null" % path)
    return mp


def _tag(lines, i, tag, what):
    """Строка i (с 1) должна быть ровно тегом tag (отступ допускается); возвращает отступ."""
    s = lines[i - 1] if 1 <= i <= len(lines) else ""
    if s.strip() != tag:
        raise SplitError("%s: тег %s должен стоять отдельной строкой, а в строке %d: %r" % (what, tag, i, s))
    return s[: len(s) - len(s.lstrip())]


def _regions(lines):
    css, js = outline.regions(lines, "page.html")
    if len(css) != 1:
        raise SplitError("нужен ровно один блок <style>, найдено %d" % len(css))
    big = [r for r in js if r[1] - r[0] + 1 > BIG_SCRIPT]
    if len(big) != 1:
        raise SplitError("нужен ровно один встроенный <script> длиннее %d строк, найдено %d" % (BIG_SCRIPT, len(big)))
    return css[0], big[0]


def split_page(lines, mp):
    (ca, cb), (ja, jb) = _regions(lines)
    ci = _tag(lines, ca - 1, "<style>", "CSS")
    _tag(lines, cb + 1, "</style>", "CSS")
    ji = _tag(lines, ja - 1, "<script>", "скрипт")
    _tag(lines, jb + 1, "</script>", "скрипт")
    if not (cb < ja - 1):
        raise SplitError("блок <style> должен стоять раньше большого скрипта")

    # начала файлов — строки заголовков (номера с 1)
    starts = []
    for e in mp["js"]:
        if e["from"] is None:
            starts.append(ja)
            continue
        hits = [i for i in range(ja, jb + 1) if outline.section_of(lines[i - 1]) == e["from"]]
        if len(hits) != 1:
            raise SplitError("карта устарела: заголовок «%s» (файл %s) встречается %d раз(а) в большом скрипте, нужен ровно один"
                             % (e["from"], e["file"], len(hits)))
        starts.append(hits[0])
    if starts != sorted(starts) or len(set(starts)) != len(starts):
        raise SplitError("заголовки в карте идут не в порядке страницы: %s" % ", ".join(
            "«%s»→%d" % (e["from"], s) for e, s in zip(mp["js"], starts)))

    files = {}
    ends = starts[1:] + [jb + 1]
    for k, (e, a, b) in enumerate(zip(mp["js"], starts, ends)):
        part = lines[a - 1 : b - 1]
        files[e["file"]] = "\n".join(([GUARD] if k else []) + part) + "\n"
    files[mp["css"]] = "\n".join(lines[ca - 1 : cb]) + "\n"
    link = '%s<link rel="stylesheet" href="%s">' % (ci, mp["css"])
    tags = ['%s<script src="%s"></script>' % (ji, e["file"]) for e in mp["js"]]
    files["index.html"] = "\n".join(lines[: ca - 2] + [link] + lines[cb + 1 : ja - 2] + tags + lines[jb + 1 :])
    # lines[cb + 1 : ja - 2]: от строки после «</style>» до строки перед «<script>» (индексы с нуля)

    back = join_files(files, mp)
    orig = "\n".join(lines)
    if back != orig:
        a, b = back.split("\n"), orig.split("\n")
        n = next((i for i in range(min(len(a), len(b))) if a[i] != b[i]), min(len(a), len(b)))
        raise SplitError("самопроверка не прошла: склейка расходится со страницей с строки %d "
                         "(у страницы должен быть перевод строки в конце)" % (n + 1))
    return files


def _get(files, path, what):
    if path not in files:
        raise SplitError("%s: в наборе нет файла %s" % (what, path))
    return files[path]


def _content(text, path):
    if not text.endswith("\n"):
        raise SplitError("у файла %s нет перевода строки в конце" % path)
    return text[:-1].split("\n")


def join_files(files, mp=None):
    html = _get(files, "index.html", "склейка").split("\n")
    out, i = [], 0
    while i < len(html):
        m = LINK_RE.match(html[i])
        if m:
            out += [m.group(1) + "<style>"] + _content(_get(files, m.group(2), "CSS"), m.group(2)) + [m.group(1) + "</style>"]
            i += 1
            continue
        m = SCRIPT_RE.match(html[i])
        if m:
            ind, body = m.group(1), []
            while i < len(html) and SCRIPT_RE.match(html[i]):
                p = SCRIPT_RE.match(html[i]).group(2)
                part = _content(_get(files, p, "скрипт"), p)
                if part and part[0] == GUARD:
                    part = part[1:]
                body += part
                i += 1
            out += [ind + "<script>"] + body + [ind + "</script>"]
            continue
        out.append(html[i])
        i += 1
    return "\n".join(out)


def _write(out, files):
    for p, t in files.items():
        full = os.path.join(out, p)
        os.makedirs(os.path.dirname(full) or ".", exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as f:
            f.write(t)


def _read_set(d):
    def rd(p):
        with open(os.path.join(d, p), encoding="utf-8", newline="") as f:
            return f.read()
    try:
        files = {"index.html": rd("index.html")}
        for line in files["index.html"].split("\n"):
            m = LINK_RE.match(line) or SCRIPT_RE.match(line)
            if m:
                files[m.group(2)] = rd(m.group(2))
    except OSError as e:
        raise SplitError("набор в %s не читается: %s" % (d, e))
    return files


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("page", nargs="?", help="страница для разреза")
    ap.add_argument("--out", required=True, help="каталог (разрез) или файл (склейка)")
    ap.add_argument("--map", default=DEFAULT_MAP)
    ap.add_argument("--join", metavar="КАТАЛОГ", help="склеить набор из каталога в файл --out")
    a = ap.parse_args(argv)
    try:
        if a.join:
            text = join_files(_read_set(a.join))
            with open(a.out, "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
            print("склеено: %s" % a.out)
        elif a.page:
            files = split_page(outline.load(a.page), load_map(a.map))
            _write(a.out, files)
            print("записано файлов: %d в %s" % (len(files), a.out))
        else:
            ap.error("нужна страница или --join")
    except SplitError as e:
        print("Ошибка: %s" % e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
