#!/usr/bin/env python3
"""Прототип нового вида: страница index_NN_<тема>.html и каталог proto-NN/ с копиями только тех
файлов набора, которые прототип меняет (docs/split-plan.md, раздел 7). Страница подключает их вместо
общих: proto-NN/js/x.js вместо js/x.js. Меток ?v= у прототипа нет.

Import map прототипа (docs/esm-plan.md, шаг 5): у ES-модулей тег не перехватит «import "./x.js"» из общего файла —
подмену делает map страницы. Строки по порядку тегов index.html, по строке на файл js/ и cards/:
  копия:  "./js/x.js": "./proto-NN/js/x.js"     — общий файл, который импортирует x, получит копию;
  общий:  "./proto-NN/js/y.js": "./js/y.js"     — копия, которая импортирует соседа «./y.js», получит общий файл.
Пока скрипты обычные, map ничего не делает. Её пишут proto.py new и sync, сверяет check_set.py (proto_errors).

  python3 tools/proto.py new [NN] тема [ФАЙЛ…] страница из index.html; теги ФАЙЛов → proto-NN/ФАЙЛ,
                                               файлы скопированы; без ФАЙЛов — копия набора целиком.
                                               Без NN — следующий свободный номер
  python3 tools/proto.py sync NN               теги страницы прототипа = теги index.html с заменами:
                                               добавить появившиеся, убрать исчезнувшие общие
  python3 tools/proto.py promote-diff NN БАЗА  diff каждого файла proto-NN/x от коммита БАЗА (копия)
                                               с путём x — для git apply --3way в основной набор.
                                               Файл, взятый в proto-NN/ позже, — от коммита его копии;
                                               убранная копия — без патча; файл не в git — отказ

Новый модуль прототипа (файла ещё нет в основном наборе) — proto-NN/js/y.js и тег с отметкой data-new:
  <script type="module" src="proto-NN/js/y.js" data-new></script>
Без отметки тег без пары в index.html — отказ: так видно файл, который в основном переименовали или убрали.
promote-diff даёт такому файлу патч создания; его тег в index.html ставят руками, без data-new.

Номер — больше всех номеров index_NN*.html и protos.html, включая удалённые прототипы: номер
удалённого заново не занимают (CLAUDE.md). Написание номера: страница index_%02d_<тема>.html
(index_07_…, index_135_…), каталог proto-<число> без нулей впереди (proto-7/, proto-135/); тег
proto-N/ на странице с другим номером — чужой и не считается заменой.

Коммит копии «до правок» делает сессия, как раньше. Код выхода 1 — отказ.
"""
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_set  # noqa: E402
import stamp  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOPIC_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
PAGE_RE = re.compile(r"^index_(\d+)(?:_.*)?\.html$")


def git_env(base):
    """Окружение git с safe.directory=* (hgfs): ключ добавляется к GIT_CONFIG_* из base, а не затирает их."""
    env = dict(base)
    n = int(env.get("GIT_CONFIG_COUNT") or 0)
    env.update({"GIT_CONFIG_COUNT": str(n + 1), "GIT_CONFIG_KEY_%d" % n: "safe.directory", "GIT_CONFIG_VALUE_%d" % n: "*"})
    return env


GIT_ENV = git_env(os.environ)
# путь кода в теге (с меткой ?v= или без): группа 2 — путь
ATTR_RE = re.compile(r"""(\b(?:src|href)\s*=\s*["'])(%s)(?:\?[^"']*)?(["'])""" % page_set.CODE_PATH, re.I)


# отметка нового модуля прототипа на его теге
NEW_RE = re.compile(r"<script\b[^>]*\sdata-new(?=[\s>=])", re.I)


class ProtoError(Exception):
    pass


def proto_dir(n):
    return "proto-%d" % n


def new_files(proto_html, main_html, n):
    """Пути новых модулей прототипа n по порядку: теги proto-n/P с отметкой data-new, а P нет в index.html."""
    main = {p for _, p in page_set.code_tags(main_html)}
    out = []
    for ln in proto_html.split("\n"):
        for _, p in page_set.code_tags(ln):
            d = proto_dir(n) + "/"
            if p.startswith(d) and p[len(d):] not in main and NEW_RE.search(ln):
                out.append(p)
    return out


def expected_tags(proto_html, main_html, n=None):
    """Теги прототипа, какими им быть: теги index.html, где путь P заменён на proto-NN/P, если такой файл
    есть в тегах прототипа. n — номер прототипа (по имени страницы): заменой считается только proto-n/P;
    без n — любой proto-<число>/P. Новый модуль прототипа n (data-new) остаётся после своего соседа сверху."""
    have = [p for _, p in page_set.code_tags(proto_html)]
    pre = re.escape(proto_dir(n)) if n is not None else r"proto-\d+"
    out = []
    for kind, path in page_set.code_tags(main_html):
        alt = next((p for p in have if re.fullmatch(pre + "/" + re.escape(path), p)), None)
        out.append((kind, alt or path))
    if n is not None:
        tags = page_set.code_tags(proto_html)
        for new_path in new_files(proto_html, main_html, n):
            i = have.index(new_path)
            prev = next((t for t in reversed(tags[:i]) if t in out), None)
            out.insert(out.index(prev) + 1 if prev else 0, tags[i])
    return out


def map_entries(tags, n):
    """[(ключ, адрес)] import map прототипа n по его тегам кода [(вид, путь)] (как expected_tags): копия proto-NN/P —
    «P → proto-NN/P», общий P — «proto-NN/P → P». Только модули набора: js/ и cards/."""
    d = proto_dir(n)
    out = []
    for kind, path in tags:
        if kind != "js":
            continue
        if path.startswith(d + "/"):
            base = path[len(d) + 1:]
            if stamp.MODULE_PATH.match(base):
                out.append((base, path))
        elif stamp.MODULE_PATH.match(path):
            out.append((d + "/" + path, path))
    return out


def with_proto_map(html, n):
    """(текст страницы прототипа n с import map по её тегам, [расхождения])."""
    changes = []
    return stamp.with_map(html, map_entries(page_set.code_tags(html), n), changes), changes


def orphans(proto_html, main_html, n):
    """[(тег, почему)]: теги proto-…/ страницы прототипа n, которые не заменяют ни один тег index.html.
    sync их не чинит: на странице остались бы две версии одного кода или чужой файл."""
    want = [p for _, p in expected_tags(proto_html, main_html, n)]
    main = {p for _, p in page_set.code_tags(main_html)}
    out = []
    for _, p in page_set.code_tags(proto_html):
        m = re.match(r"proto-(\d+)/(.+)$", p)
        if not m or p in want:
            continue
        if int(m.group(1)) != n or m.group(1) != str(n):
            out.append((p, "каталог другого прототипа: у страницы номер %d, её каталог — %s/" % (n, proto_dir(n))))
        elif m.group(2) not in main:
            out.append((p, "в index.html нет %s (переименован или убран): перенеси правку в новый файл "
                           "(скопируй его в %s/ и поправь тег) или убери копию и тег; это новый модуль прототипа — "
                           "поставь на тег отметку data-new" % (m.group(2), proto_dir(n))))
    return out


def used_numbers(root):
    """Номера прототипов: index_NN*.html в корне и номера и ссылки в protos.html, включая удалённые."""
    nums = {int(PAGE_RE.match(f).group(1)) for f in os.listdir(root) if PAGE_RE.match(f)}
    path = os.path.join(root, "protos.html")
    if os.path.isfile(path):
        text = _read(path)
        nums |= {int(x) for x in re.findall(r"<tr>\s*<td>\s*(\d+)\s*</td>", text)}
        nums |= {int(x) for x in re.findall(r"\bindex_(\d+)", text)}
    return nums


def next_number(root):
    return max(used_numbers(root) | {0}) + 1


def _read(path):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as e:
        raise ProtoError("не прочитать %s: %s" % (os.path.relpath(path, ROOT), e))


def _write(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def _number(s):
    if not s.isdigit() or int(s) == 0:
        raise ProtoError("номер прототипа — целое число больше 0, а не «%s»" % s)
    return int(s)


def _pages(root, n):
    return sorted(f for f in os.listdir(root) if PAGE_RE.match(f) and int(PAGE_RE.match(f).group(1)) == n)


def _code_lines(html):
    """{путь: номер строки} тегов кода; тег кода — один на строке (так они стоят в index.html)."""
    out = {}
    for i, ln in enumerate(html.split("\n")):
        tags = page_set.code_tags(ln)
        if len(tags) > 1:
            raise ProtoError("в строке %d два тега кода: proto.py правит теги построчно — разнеси их" % (i + 1))
        if tags:
            out[tags[0][1]] = i
    return out


def _unstamp(line, sub=None):
    """Строка тега без метки ?v=; sub — новый путь вместо прежнего."""
    return ATTR_RE.sub(lambda m: m.group(1) + (sub or m.group(2)) + m.group(3), line)


def new(root, n, topic, files):
    if not TOPIC_RE.match(topic):
        raise ProtoError("тема — латиницей, строчными, через дефис (например filtry-nad-derevom), а не «%s»" % topic)
    if n is None:
        n = next_number(root)
    busy = _pages(root, n)
    if busy or os.path.exists(os.path.join(root, proto_dir(n))):
        raise ProtoError("номер %d занят: %s — следующий свободный: %d" % (n, ", ".join(busy) or proto_dir(n) + "/", next_number(root)))
    if n < next_number(root):
        raise ProtoError("номер %d не больше уже взятых (index_NN*.html и protos.html, включая удалённые): "
                         "следующий свободный: %d" % (n, next_number(root)))
    main = _read(os.path.join(root, "index.html"))
    tags = [p for _, p in page_set.code_tags(main)]
    if not tags:
        raise ProtoError("index.html цельный (тегов кода нет): прототип нового вида делают из разрезанного набора")
    files = [re.sub(r"^\./", "", f.replace("\\", "/")) for f in files]
    bad = [f for f in files if f not in tags]
    if bad:
        raise ProtoError("файла нет в наборе index.html: %s (набор: теги js/, css/, cards/ страницы)" % ", ".join(bad))
    take = set(files or tags)
    for p in tags:
        if not os.path.isfile(os.path.join(root, p)):
            raise ProtoError("тег index.html указывает на файл %s, а его нет" % p)
    d = proto_dir(n)

    def line(ln):
        t = page_set.code_tags(ln)
        if not t:
            return ln
        return _unstamp(ln, d + "/" + t[0][1] if t[0][1] in take else None)

    _code_lines(main)  # проверка: один тег на строке
    page = "index_%02d_%s.html" % (n, topic)
    for p in sorted(take):
        dst = os.path.join(root, d, p)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(root, p), dst)
    try:
        # import map index.html (метки набора) — не про прототип: её место занимает map подмены файлов
        text = with_proto_map("\n".join(line(ln) for ln in main.split("\n")), n)[0]
    except page_set.PageSetError as e:
        raise ProtoError("import map прототипа: %s" % e)
    _write(os.path.join(root, page), text)
    print("создано: %s и %s/ (%s)" % (page, d, ", ".join(sorted(take))))
    print("дальше: строка в protos.html, коммит «Прототип %d: копия index.html» до правок" % n)
    return page


def _proto_page(root, n):
    pages = _pages(root, n)
    if not pages:
        raise ProtoError("прототипа %d нет: нет страницы index_%02d_<тема>.html" % (n, n))
    if len(pages) > 1:
        raise ProtoError("у номера %d несколько страниц: %s" % (n, ", ".join(pages)))
    return pages[0]


def sync(root, n):
    page = _proto_page(root, n)
    html = _read(os.path.join(root, page))
    main = _read(os.path.join(root, "index.html"))
    if not page_set.code_tags(html):
        raise ProtoError("%s цельный (тегов кода нет): sync — только для прототипа нового вида" % page)
    bad = orphans(html, main, n)
    if bad:
        raise ProtoError("sync не может свести теги %s — страница не изменена:\n%s" % (
            page, "\n".join("   %s: %s" % x for x in bad)))
    want = expected_tags(html, main, n)
    want_paths = [p for _, p in want]
    main_lines, mtext = _code_lines(main), main.split("\n")
    lines = html.split("\n")
    added, removed = [], []
    # убрать общие теги, которых больше нет в index.html (своих proto-NN/ без пары нет: orphans выше)
    for p, i in sorted(_code_lines(html).items(), key=lambda x: -x[1]):
        if p not in want_paths:
            del lines[i]
            removed.append(p)
    # добавить теги index.html, которых нет у прототипа: после предыдущего тега по порядку
    for k, (_, p) in enumerate(want):
        have = _code_lines("\n".join(lines))
        if p in have:
            continue
        prev = next((have[q] for _, q in reversed(want[:k]) if q in have), None)
        nxt = next((have[q] for _, q in want[k + 1:] if q in have), None)
        at = prev + 1 if prev is not None else nxt
        if at is None:
            raise ProtoError("у %s не осталось тегов кода: не к чему приставить %s" % (page, p))
        lines.insert(at, _unstamp(mtext[main_lines[p]]))
        added.append(p)
    text = "\n".join(lines)
    try:
        text, mapped = with_proto_map(text, n)
    except page_set.PageSetError as e:
        raise ProtoError("import map %s: %s" % (page, e))
    if text != html:
        _write(os.path.join(root, page), text)
    for p in added:
        print("добавлен тег %s" % p)
    for p in removed:
        print("убран тег %s (его нет в index.html)" % p)
    if mapped:
        print("import map прототипа переписана по тегам: строк поменялось %d" % len(mapped))
    if page_set.code_tags(text) != want:
        print("порядок тегов %s не совпадает с index.html — поправь руками" % page)
        return 1
    if not added and not removed and not mapped:
        print("%s: теги и import map уже как у index.html" % page)
    return 0


def _git(root, *args):
    r = subprocess.run(["git", "-C", root, *args], capture_output=True, text=True, env=GIT_ENV)
    if r.returncode:
        raise ProtoError("git %s: %s" % (args[0], r.stderr.strip()))
    return r.stdout


def promote_diff(root, n, base):
    """diff каждого файла proto-NN/x с путём x. База файла — БАЗА (коммит копии страницы), а файла,
    которого в БАЗЕ нет, — последний коммит, где он появился в proto-NN/ (копия, взятая позже): иначе
    патч создания файла не ляжет на общий x. Копия, которой больше нет, — не патч удаления общего x:
    пропуск с предупреждением. Неотслеживаемые файлы в proto-NN/ — отказ."""
    d = proto_dir(n)
    if not os.path.isdir(os.path.join(root, d)):
        raise ProtoError("каталога %s/ нет: у прототипа %d нет своих файлов" % (d, n))
    r = subprocess.run(["git", "-C", root, "rev-parse", "--verify", "-q", base + "^{commit}"], capture_output=True,
                       text=True, env=GIT_ENV)
    if r.returncode:
        raise ProtoError("коммита %s нет: БАЗА — коммит копии «Прототип %d: копия …»" % (base, n))
    loose = _git(root, "ls-files", "--others", "--exclude-standard", "--", d + "/").split()
    if loose:
        raise ProtoError("в %s/ есть файлы не в git — добавь их (git add) и закоммить копию до правок "
                         "(«Прототип %d: копия js/x.js»): %s" % (d, n, ", ".join(loose)))
    in_base = set(_git(root, "ls-tree", "-r", "--name-only", base, "--", d + "/").split())
    tracked = set(_git(root, "ls-files", "--", d + "/").split())
    page, main = _pages(root, n), os.path.join(root, "index.html")
    fresh = set(new_files(_read(os.path.join(root, page[0])), _read(main), n)) if len(page) == 1 and os.path.isfile(main) else set()
    out = []
    for p in sorted(in_base | tracked):
        if not os.path.isfile(os.path.join(root, p)):
            print("%s: копии больше нет — прототип вернулся к общему %s, патча нет" % (p, p[len(d) + 1:]),
                  file=sys.stderr)
            continue
        fb = base
        if p not in in_base and p not in fresh:  # новый модуль (data-new) — патч создания от БАЗЫ
            added = _git(root, "log", "--diff-filter=A", "--format=%H", "--", p).split()
            if not added:
                raise ProtoError("%s не закоммичен: закоммить копию до правок («Прототип %d: копия %s»)"
                                 % (p, n, p[len(d) + 1:]))
            fb = added[0]
        # --relative срезает приставку proto-NN/: в патче путь x, как в основном наборе
        out.append(_git(root, "diff", "--no-color", "--full-index", "--no-renames", "--relative=%s/" % d, fb, "--", p))
    text = "".join(out)
    sys.stdout.write(text)
    if not text:
        print("%s/: правок от %s нет" % (d, base), file=sys.stderr)
    return 0


def main(argv, root=ROOT):
    try:
        if len(argv) >= 2 and argv[0] == "new":
            if argv[1].isdigit():
                if len(argv) < 3:
                    raise ProtoError("после номера нужна тема")
                new(root, _number(argv[1]), argv[2], argv[3:])
            else:
                new(root, None, argv[1], argv[2:])
            return 0
        if len(argv) == 2 and argv[0] == "sync":
            return sync(root, _number(argv[1]))
        if len(argv) == 3 and argv[0] == "promote-diff":
            return promote_diff(root, _number(argv[1]), argv[2])
    except ProtoError as e:
        print("Ошибка: %s" % e)
        return 1
    print(__doc__.strip())
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
