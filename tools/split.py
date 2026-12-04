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
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import outline  # noqa: E402

DEFAULT_MAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "split_map.json")
BIG_SCRIPT = 1000  # строк: больший встроенный скрипт режется, меньшие остаются в HTML
GUARD = 'if(document.getElementById("learnRefused"))throw new Error("Учебный режим: показ не запущен");'
MOVED_HEAD = "// ── Нужны при загрузке этого файла: перенесены при разрезе (tools/split_map.json). Ниже код не добавлять ──"
FUNC_RE = r"^(?:async\s+)?function\s*\*?\s*%s\s*\("
LINK_RE = re.compile(r'^(\s*)<link rel="stylesheet" href="(css/[^"?]+)(?:\?v=[0-9a-fA-F]+)?">$')
SCRIPT_RE = re.compile(r'^(\s*)<script src="(js/[^"?]+)(?:\?v=[0-9a-fA-F]+)?"></script>$')
# карточка в группе тегов js/: склейка оставляет строку на месте, разрывая встроенный скрипт
CARDS_SRC_RE = re.compile(r'^\s*<script src="(cards/[^"]+)"[^>]*></script>\s*$')
# файл прототипа в группе тегов js/ — отказ склейки; assets/… рядом с группой — обычное дело
FOREIGN_SRC_RE = re.compile(r'^\s*<script src="(proto-[^/"]+/[^"]+)"[^>]*></script>\s*$')
# метка ?v= на пути кода основного набора в кавычках: js/, css/, cards/ (proto-NN/, assets/, api/ — без меток)
STAMP_RE = re.compile(r"""(["'](?:js|css|cards)/[^"'?#>\s]+)\?v=[0-9a-fA-F]*(["'])""")
DECL_RE = re.compile(r"^(?:const|let|class)\s")
TAIL_HINT = "после блока перенесённых функций код не добавлять"


class SplitError(Exception):
    pass


def bare_stamps(text):
    """Текст index.html без меток ?v= на тегах js/, css/, cards/: склейка их не хранит."""
    return STAMP_RE.sub(r"\1\2", text or "")


def _cut_cards(lines):
    """Строки cards/, которые прерывают встроенный скрипт (</script>, строки cards/, <script>), — так их
    оставляет склейка. Возвращает (строки без таких разрывов, [(номер с 1 строки сразу после разрыва
    в новых строках, строки cards/)])."""
    out, breaks, i = [], [], 0
    while i < len(lines):
        if lines[i].strip() == "</script>":
            k = i + 1
            while k < len(lines) and CARDS_SRC_RE.match(lines[k]):
                k += 1
            if k > i + 1 and k < len(lines) and lines[k].strip() == "<script>" and lines[k] == lines[i].replace("</", "<"):
                breaks.append((len(out) + 1, lines[i + 1 : k]))
                i = k + 1
                continue
        out.append(lines[i])
        i += 1
    return out, breaks


def load_map(path):
    try:
        with open(path, encoding="utf-8") as f:
            mp = json.load(f)
    except (OSError, ValueError) as e:
        raise SplitError("карта %s не читается: %s" % (path, e))
    if not isinstance(mp.get("css"), str) or not mp.get("js"):
        raise SplitError("в карте %s нужны ключи css (путь) и js (список файлов)" % path)
    mp.setdefault("move", [])
    if not isinstance(mp["js"], list) or not isinstance(mp["move"], list):
        raise SplitError("в карте %s js и move должны быть списками" % path)
    for k, e in enumerate(mp["js"]):
        if not isinstance(e, dict) or "file" not in e or "from" not in e:
            raise SplitError("в карте %s у файла №%d нет file или from (нужен словарь)" % (path, k + 1))
    for k, m in enumerate(mp["move"]):
        if not isinstance(m, dict) or not all(isinstance(m.get(x), str) for x in ("name", "to", "before")):
            raise SplitError("в карте %s у переноса №%d должны быть строки name, to и before" % (path, k + 1))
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


def _is_comment(s):
    s = s.strip()
    return bool(s) and s.startswith(("//", "/*", "*"))


def _lead(lines, start, stop_at_header):
    """Первая строка блока единицы, начатой в строке start (с 1): комментарии подряд сразу над ней."""
    i = start
    while i > 1 and _is_comment(lines[i - 2]) and not (stop_at_header and outline.section_of(lines[i - 2])):
        i -= 1
    return i


def _units(lines, a, b, path="page.html"):
    return [u for u in outline.Map(path, lines).units if a <= u[0] <= b]


def _check_dups(lines, units):
    """Имена const/let/class верхнего уровня не повторяются (повтор function цельный скрипт терпит)."""
    seen = {}
    for u in units:
        if u[2] and DECL_RE.match(lines[u[0] - 1].strip()):
            if u[2] in seen:
                raise SplitError("имя «%s» объявлено дважды (const/let/class): строки %d и %d; "
                                 "в наборе файлов это одна область имён" % (u[2], seen[u[2]], u[0]))
            seen[u[2]] = u[0]


def _extract_moves(lines, ja, jb, mp):
    """Убирает из большого скрипта блоки функций из mp["move"].
    Возвращает (строки без блоков, jb после удаления, {файл: [строки блоков в порядке карты]})."""
    moves = mp.get("move", [])
    if not moves:
        return lines, jb, {}, set()
    files = {e["file"] for e in mp["js"]}
    units = _units(lines, ja, jb)
    removed, blocks = set(), {}
    for m in moves:
        name, to, before = m["name"], m["to"], m["before"]
        if to not in files:
            raise SplitError("перенос функции «%s»: файла %s нет в карте" % (name, to))
        us = [u for u in units if u[2] == name]
        if len(us) != 1:
            raise SplitError("перенос функции «%s»: единица с таким именем найдена %d раз(а), нужна одна" % (name, len(us)))
        u = us[0]
        if not re.match(FUNC_RE % re.escape(name), lines[u[0] - 1].strip()):
            raise SplitError("перенос «%s»: это не объявление function (строка %d: %r); переносятся только функции, "
                             "у const и let подъёма нет" % (name, u[0], lines[u[0] - 1].strip()))
        a = _lead(lines, u[0], True)
        if a > 1 and outline.section_of(lines[a - 2]):
            raise SplitError("перенос функции «%s»: заголовок раздела стоит прямо над её комментариями, "
                             "блок не отделить от границы файла" % name)
        bs = [x for x in units if x[2] == before]
        if len(bs) != 1:
            raise SplitError("перенос функции «%s»: единица «%s» (before) найдена %d раз(а), нужна одна" % (name, before, len(bs)))
        if _lead(lines, bs[0][0], False) != u[1] + 1:
            raise SplitError("перенос функции «%s»: сразу после неё (строка %d) начинается не единица «%s»; "
                             "укажите в before ту единицу, что идёт следом" % (name, u[1] + 1, before))
        rng = set(range(a, u[1] + 1))
        if rng & removed:
            raise SplitError("перенос функции «%s»: блок пересекается с другим переносом" % name)
        removed |= rng
        blocks.setdefault(to, []).append(lines[a - 1 : u[1]])
    rest = [l for i, l in enumerate(lines) if i + 1 not in removed]
    return rest, jb - len(removed), {to: [l for b in bl for l in b] for to, bl in blocks.items()}, removed


def split_page(lines, mp):
    orig = "\n".join(lines)
    lines, breaks = _cut_cards(lines)
    (ca, cb), (ja, jb) = _regions(lines)
    ci = _tag(lines, ca - 1, "<style>", "CSS")
    _tag(lines, cb + 1, "</style>", "CSS")
    ji = _tag(lines, ja - 1, "<script>", "скрипт")
    _tag(lines, jb + 1, "</script>", "скрипт")
    if not (cb < ja - 1):
        raise SplitError("блок <style> должен стоять раньше большого скрипта")

    for n, cl in breaks:
        if not ja < n <= jb:
            raise SplitError("строка %s прерывает встроенный скрипт вне большого: разрыв для cards/ возможен "
                             "только на границе файлов js/" % CARDS_SRC_RE.match(cl[0]).group(1))
    _check_dups(lines, _units(lines, ja, jb))
    lines, jb, tails, removed = _extract_moves(lines, ja, jb, mp)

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
    heads = [(e, s) for e, s in zip(mp["js"], starts) if e["from"] is not None]
    if heads:
        units = _units(lines, ja, jb)
        for e, i in heads:
            if any(u[0] < i <= u[1] for u in units):
                raise SplitError("заголовок «%s» (строка %d, файл %s) стоит внутри функции или другой единицы; "
                                 "граница файла возможна только между единицами верхнего уровня" % (e["from"], i, e["file"]))
            if lines[i - 1] != lines[i - 1].lstrip():
                raise SplitError("заголовок «%s» (строка %d, файл %s) стоит с отступом; граница файла — "
                                 "заголовок без отступа" % (e["from"], i, e["file"]))
    if starts != sorted(starts) or len(set(starts)) != len(starts):
        raise SplitError("заголовки в карте идут не в порядке страницы: %s" % ", ".join(
            "«%s»→%d" % (e["from"], s) for e, s in zip(mp["js"], starts)))

    # разрывы cards/ — между файлами js/: строка после разрыва — начало файла (номера после переносов)
    cards_before = {}
    for n, cl in breaks:
        post = n - len([r for r in removed if r < n])
        if post not in starts[1:]:
            raise SplitError("строка %s (строка %d склейки) стоит не на границе файлов js/: разрыв встроенного скрипта "
                             "для cards/ возможен только перед заголовком файла из карты" % (CARDS_SRC_RE.match(cl[0]).group(1), n))
        cards_before.setdefault(starts.index(post), []).extend(cl)

    files = {}
    ends = starts[1:] + [jb + 1]
    for k, (e, a, b) in enumerate(zip(mp["js"], starts, ends)):
        part = lines[a - 1 : b - 1]
        tail = [MOVED_HEAD] + tails[e["file"]] if e["file"] in tails else []
        files[e["file"]] = "\n".join(([GUARD] if k else []) + part + tail) + "\n"
    files[mp["css"]] = "\n".join(lines[ca - 1 : cb]) + "\n"
    link = '%s<link rel="stylesheet" href="%s">' % (ci, mp["css"])
    tags = []
    for k, e in enumerate(mp["js"]):
        tags += cards_before.get(k, []) + ['%s<script src="%s"></script>' % (ji, e["file"])]
    files["index.html"] = "\n".join(lines[: ca - 2] + [link] + lines[cb + 1 : ja - 2] + tags + lines[jb + 1 :])
    # lines[cb + 1 : ja - 2]: от строки после «</style>» до строки перед «<script>» (индексы с нуля)

    back = join_files(files, mp)
    if back != orig:
        a, b = back.split("\n"), orig.split("\n")
        n = next((i for i in range(min(len(a), len(b))) if a[i] != b[i]), min(len(a), len(b)))
        raise SplitError("самопроверка не прошла: склейка расходится со страницей с строки %d" % (n + 1))
    return files


def _get(files, path, what):
    if path not in files:
        raise SplitError("%s: в наборе нет файла %s" % (what, path))
    return files[path]


def _content(text, path):
    if not text.endswith("\n"):
        raise SplitError("у файла %s нет перевода строки в конце" % path)
    return text[:-1].split("\n")


def _take_tail(part, path, names):
    """Отделяет от файла блок перенесённых функций: (строки файла без блока, {имя: строки блока})."""
    idx = [i for i, l in enumerate(part) if l == MOVED_HEAD]
    if not names:
        if idx:
            raise SplitError("в %s есть блок перенесённых функций, а в карте переносов в этот файл нет" % path)
        return part, {}
    if len(idx) != 1:
        raise SplitError("в %s заголовок блока перенесённых функций встречается %d раз(а), нужен один" % (path, len(idx)))
    tail, part = part[idx[0] + 1 :], part[: idx[0]]
    pg = ["<script>"] + tail + ["</script>"]
    us = _units(pg, 1, len(pg))
    got = {}
    order = []
    for u in us:
        blk = pg[_lead(pg, u[0], False) - 1 : u[1]]
        if u[2] in got:
            raise SplitError("в блоке перенесённых функций %s имя «%s» встречается дважды" % (path, u[2]))
        got[u[2]] = blk
        order.append(blk)
    if [l for b in order for l in b] != tail:
        raise SplitError("блок перенесённых функций в %s не разбирается на функции подряд; %s" % (path, TAIL_HINT))
    if set(got) != set(names):
        raise SplitError("в блоке перенесённых функций %s: найдено %s, в карте %s; %s" % (path, sorted(got), sorted(names), TAIL_HINT))
    return part, got


def _put_back(body, moves, blocks, marks=None):
    """Возвращает блоки на место: каждый — перед блоком единицы before (с её комментариями сверху).
    marks — индексы в body (разрывы cards/): сдвигаются вместе с текстом; блок, вставленный ровно на
    разрыве, остаётся перед ним."""
    marks = marks if marks is not None else []
    pending = list(moves)
    while pending:
        pg = ["<script>"] + body + ["</script>"]
        units = _units(pg, 1, len(pg))
        for m in pending:
            bs = [u for u in units if u[2] == m["before"]]
            if len(bs) > 1:
                raise SplitError("склейка функции «%s»: единица «%s» (before) найдена %d раз(а)" % (m["name"], m["before"], len(bs)))
            if bs:
                k = _lead(pg, bs[0][0], False) - 2  # индекс в body
                body[k:k] = blocks[m["name"]]
                marks[:] = [x + len(blocks[m["name"]]) if x >= k else x for x in marks]
                pending.remove(m)
                break
        else:
            raise SplitError("склейка: не нашлась единица before для функций %s" % ", ".join("«%s»" % m["name"] for m in pending))
    return body


def join_files(files, mp=None):
    moves = (mp or {}).get("move", [])
    html = _get(files, "index.html", "склейка").split("\n")
    out, i, first = [], 0, True
    while i < len(html):
        m = LINK_RE.match(html[i])
        if m:
            out += [m.group(1) + "<style>"] + _content(_get(files, m.group(2), "CSS"), m.group(2)) + [m.group(1) + "</style>"]
            i += 1
            continue
        m = SCRIPT_RE.match(html[i])
        if m:
            ind, body, blocks, breaks = m.group(1), [], {}, []
            while i < len(html):
                mm = SCRIPT_RE.match(html[i])
                if not mm:
                    other = FOREIGN_SRC_RE.match(html[i])
                    if other:
                        raise SplitError("в группе <script src> стоит файл %s из папки прототипа: --join собирает только "
                                         "набор основного вида (js/ и cards/)" % other.group(1))
                    k = i
                    while k < len(html) and CARDS_SRC_RE.match(html[k]):
                        k += 1
                    if k > i and k < len(html) and SCRIPT_RE.match(html[k]):
                        # карточки между файлами js/: строки остаются на месте, встроенный скрипт прерывается
                        breaks.append((len(body), html[i:k]))
                        i = k
                        continue
                    break
                p = mm.group(2)
                part = _content(_get(files, p, "скрипт"), p)
                if not first:
                    if not part or part[0] != GUARD:
                        raise SplitError("файл %s (не первый) должен начинаться строкой-проверкой учебного режима" % p)
                    part = part[1:]
                first = False
                part, got = _take_tail(part, p, [mv["name"] for mv in moves if mv["to"] == p])
                blocks.update(got)
                body += part
                i += 1
            marks = [b[0] for b in breaks]
            body = _put_back(body, [mv for mv in moves if mv["name"] in blocks], blocks, marks)
            out.append(ind + "<script>")
            prev = 0
            for at, (_, cl) in zip(marks, breaks):
                out += body[prev:at] + [ind + "</script>"] + cl + [ind + "<script>"]
                prev = at
            out += body[prev:] + [ind + "</script>"]
            continue
        out.append(html[i])
        i += 1
    return "\n".join(out)


def _write(out, files):
    """Пишет набор во временный каталог рядом с out, убирает прежние index.html, css/app.css и js/*.js,
    которых нет в новом наборе, и переносит файлы на место. Ошибка записи — SplitError."""
    out = os.path.abspath(out)
    tmp = None
    try:
        os.makedirs(out, exist_ok=True)
        tmp = tempfile.mkdtemp(prefix=".split-", dir=os.path.dirname(out))
        for p, t in files.items():
            full = os.path.join(tmp, p)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w", encoding="utf-8", newline="\n") as f:
                f.write(t)
        old = ["index.html", "css/app.css"]
        jd = os.path.join(out, "js")
        if os.path.isdir(jd):
            old += ["js/" + n for n in os.listdir(jd) if n.endswith(".js")]
        for p in old:
            if p not in files and os.path.isfile(os.path.join(out, p)):
                os.remove(os.path.join(out, p))
        for p in files:
            full = os.path.join(out, p)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            os.replace(os.path.join(tmp, p), full)
    except OSError as e:
        raise SplitError("запись в %s не удалась: %s" % (out, e))
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


def roundtrip_errors(files, mp):
    """Склейка набора и разрез обратно дают те же байты (метки ?v= в index.html не в счёт: склейка их не
    хранит). None — круг сходится, иначе строка причины. Файлы cards/ в круг не входят: склейка оставляет
    их теги на месте."""
    try:
        again = split_page(join_files(files, mp).split("\n"), mp)
    except SplitError as e:
        return str(e)
    mine = {p: t for p, t in files.items() if not p.startswith("cards/")}
    for p in sorted(set(mine) | set(again)):
        a, b = mine.get(p), again.get(p)
        if p == "index.html":
            a, b = bare_stamps(a), bare_stamps(b)
        if a != b:
            return "файл %s расходится с повторным разрезом набора" % p
    return None


def read_set(d):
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
            files = read_set(a.join)
            has_moved = any(MOVED_HEAD in f.split("\n") for f in files.values())
            if has_moved and not os.path.exists(a.map):
                raise SplitError("в наборе есть блок перенесённых функций, а карты %s нет: склейке нужны before" % a.map)
            text = join_files(files, load_map(a.map) if has_moved else None)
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
