#!/usr/bin/env python3
"""Замок index.html: одна сессия за раз переносит в основной макет или правит его.

Над репозиторием работают несколько сессий Claude, каждая в своём рабочем каталоге (worktree). Две сессии, которые
правят index.html одновременно, потом сводят конфликт в файле на 45 000 строк. Замок говорит, кто сейчас правит.

Замок — файл <git-common-dir>/consolem/index.lock: его видят все рабочие каталоги этой машины (в git он не попадает).
Основной макет — набор файлов: index.html и код страницы в js/, css/, cards/. Замок ядра (index.lock) держит
index.html, js/ и css/. У каждой карточки cards/<имя>.js свой замок рядом (cards-<имя>.lock): две сессии правят разные
карточки одновременно. Правка index.html, которая меняет только метки ?v= (tools/stamp.py), — не правка ядра.
Прототипы (index_NN*.html, proto-NN/) и общие файлы (api/, assets/, tests/) под замком не стоят.
Другие машины и люди (altumur) замок не видят: от них защищают rebase перед push и перенос правкой, а не копией
(скилл proto-promote).

    python3 tools/index_lock.py status      кто держит замок; в каких рабочих каталогах есть правки index.html без push
    python3 tools/index_lock.py take [что]  взять замок («прототип 109» — что переносим); занят другим — отказ, код 1
    python3 tools/index_lock.py release     снять свой замок (после push)
    python3 tools/index_lock.py release --force   снять чужой замок — только пользователь, в своём терминале
    python3 tools/index_lock.py take [что] --card cards/x.js    то же для замка карточки (и release … --card)
    python3 tools/index_lock.py --selftest  проверить сам скрипт на временном репозитории (или selftest)

status показывает замок ядра и замки всех карточек.

Замок свободен, если:
- его нет или он свой (тот же рабочий каталог);
- рабочего каталога владельца больше нет;
- владелец не трогал замок больше LOCK_TTL_H часов (брошенный): каждая правка index.html через хук обновляет время;
- владелец сделал push и забыл снять замок: index.html в origin/main изменился с базы замка, HEAD владельца уже
  в origin/main, а его index.html совпадает с origin/main.
Для ядра «index.html» здесь — index.html, js/ и css/ без меток ?v=; для карточки — её файл.

Хук .claude/hooks/index_lock.py зовёт эти же функции перед правкой index.html и после неё.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile

LOCK_TTL_H = 2          # часов без правки: старше — замок брошен
RECENT_H = 24           # часов: правка index.html без push свежее этого — показываем
TARGET = "index.html"
CORE_DIRS = ("js", "css")   # код ядра рядом с index.html
CARDS = "cards"             # у каждой карточки cards/<имя>.js свой замок
# метка ?v= пути кода страницы в значении src/href: до 8 шестнадцатеричных знаков и сразу кавычка (как ставит stamp.py)
STAMP_RE = re.compile(rb"""(\b(?:src|href)\s*=\s*["'](?:js|css|cards)/[^"'?#>\s]+)\?v=[0-9a-f]{0,8}(?=["'])""", re.I)


def git(cwd, *args, check=False):
    r = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=20)
    if check and r.returncode:
        raise RuntimeError(r.stderr.strip() or f"git {' '.join(args)}: код {r.returncode}")
    return r


def toplevel(cwd):
    r = git(cwd, "rev-parse", "--show-toplevel")
    return os.path.realpath(r.stdout.strip()) if r.returncode == 0 else None


def lock_dir(cwd):
    r = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir", check=True)
    return os.path.join(r.stdout.strip(), "consolem")


def lock_path(cwd, card=None):
    """Файл замка: ядра (index.lock) или карточки cards/<имя>.js (cards-<имя>.lock рядом)."""
    if not card:
        return os.path.join(lock_dir(cwd), "index.lock")
    return os.path.join(lock_dir(cwd), "cards-" + card[len(CARDS) + 1:].replace("/", "--") + ".lock")


def lock_name(card=None):
    """Что держит замок, для сообщений: index.html (ядро) или путь карточки."""
    return card or TARGET


def card_rel(cwd, card):
    """Путь карточки от корня репозитория: cards/<имя>.js. Не карточка — ValueError."""
    top = toplevel(cwd) or os.path.realpath(cwd)
    p = os.path.realpath(os.path.join(cwd, card))
    rel = os.path.relpath(p, top).replace(os.sep, "/")
    if not re.fullmatch(CARDS + r"/[^/].*\.js", rel) or rel.startswith(".."):
        raise ValueError(f"{card} — не карточка: замок карточки только на cards/<имя>.js")
    return rel


# метка в куске текста без атрибута (old_string/new_string правки Edit): путь с начала пути, за меткой — кавычка
# или конец куска
PIECE_RE = re.compile(rb"""((?<![\w./-])(?:js|css|cards)/[^"'?#>\s]+)\?v=[0-9a-f]{0,8}(?=["']|\Z)""", re.I)


def unstamp(data):
    """Текст (bytes) без меток ?v= у путей js/, css/, cards/ в src/href: правка только меток — не правка ядра."""
    return STAMP_RE.sub(rb"\1", data)


def unstamp_piece(data):
    """Кусок index.html (bytes) без меток: и в src/href, и в пути без атрибута, если за меткой кавычка или конец куска."""
    return PIECE_RE.sub(rb"\1", unstamp(data))


def page_bytes(cwd, ref):
    """index.html в коммите ref или в рабочем каталоге (ref None); нет — None."""
    if ref is None:
        try:
            with open(os.path.join(cwd, TARGET), "rb") as f:
                return f.read()
        except OSError:
            return None
    r = subprocess.run(["git", "-C", cwd, "show", f"{ref}:{TARGET}"], capture_output=True, timeout=20)
    return r.stdout if r.returncode == 0 else None


def changed(cwd, a, b=None, card=None):
    """Ядро (card None: index.html без меток ?v=, js/, css/) или файл карточки изменились между a и b.
    b None — рабочий каталог cwd (корень репозитория), с новыми файлами без коммита."""
    revs = [a] + ([b] if b else [])
    paths = [card] if card else list(CORE_DIRS)
    if git(cwd, "diff", "--quiet", *revs, "--", *paths).returncode:
        return True
    if b is None and git(cwd, "ls-files", "--others", "--exclude-standard", "--", *paths).stdout.strip():
        return True
    if card:
        return False
    if git(cwd, "diff", "--quiet", *revs, "--", TARGET).returncode == 0:
        return False
    x, y = page_bytes(cwd, a), page_bytes(cwd, b)
    return x is None or y is None or unstamp(x) != unstamp(y)


def newest(cwd, card=None):
    """Время последней правки ядра (index.html, js/, css/) или файла карточки в каталоге cwd."""
    names = [card, CARDS] if card else [TARGET, *CORE_DIRS]
    t = 0.0
    for n in names:
        p = os.path.join(cwd, n)
        if not os.path.exists(p):
            continue
        t = max(t, os.path.getmtime(p))
        if card:
            break                                     # файл карточки есть: каталог cards/ не нужен
        for dp, dn, fn in os.walk(p) if os.path.isdir(p) else ():
            for x in dn + fn:
                try:
                    t = max(t, os.path.getmtime(os.path.join(dp, x)))
                except OSError:
                    pass
    return t


def now():
    return datetime.datetime.now(datetime.timezone.utc)


def stamp():
    return now().isoformat(timespec="seconds")


def read_lock(cwd, card=None):
    try:
        with open(lock_path(cwd, card), encoding="utf-8") as f:
            lk = json.load(f)
        return lk if isinstance(lk, dict) else None
    except (OSError, ValueError):
        return None


def write_lock(cwd, data):
    """Атомарная замена: читатель видит старый или новый файл, не половину. Карточка — data["card"]."""
    p = lock_path(cwd, data.get("card"))
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = f"{p}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, p)


def create_lock(cwd, data):
    """Новый замок: O_EXCL — из двух сессий, взявших его в одну миллисекунду, выигрывает одна."""
    p = lock_path(cwd, data.get("card"))
    os.makedirs(os.path.dirname(p), exist_ok=True)
    fd = os.open(p, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)


def rev(cwd, ref):
    r = git(cwd, "rev-parse", "--verify", "-q", ref)
    return r.stdout.strip() if r.returncode == 0 else None


def pushed(lk, cwd):
    """Владелец сделал push своей правки index.html (ядра или карточки замка) и не снял замок."""
    owner, base, card = lk.get("owner") or "", lk.get("base"), lk.get("card")
    if not base or not rev(cwd, "origin/main"):
        return False
    if not changed(cwd, base, "origin/main", card):
        return False                                  # index.html в origin/main с базы не менялся
    head = rev(owner, "HEAD")
    if not head or git(cwd, "merge-base", "--is-ancestor", head, "origin/main").returncode:
        return False                                  # у владельца есть коммиты без push
    return not changed(owner, "origin/main", None, card)


def expired(lk, cwd):
    """Почему замок больше не действует, или None."""
    owner = lk.get("owner") or ""
    if not os.path.isdir(owner):
        return "рабочего каталога владельца больше нет"
    try:
        at = datetime.datetime.fromisoformat(lk.get("at", ""))
    except (TypeError, ValueError):
        at = None
    if at is None or at.tzinfo is None or now() - at > datetime.timedelta(hours=LOCK_TTL_H):
        return f"владелец не правил {lock_name(lk.get('card'))} больше {LOCK_TTL_H} ч — замок брошен"
    if pushed(lk, cwd):
        return "владелец уже сделал push"
    return None


def lock_state(cwd, card=None):
    """(замок или None, свободен ли он для cwd, почему). card — замок карточки cards/<имя>.js."""
    lk = read_lock(cwd, card)
    if not lk:
        return None, True, "замка нет"
    if lk.get("owner") == toplevel(cwd):
        return lk, True, "замок свой"
    why = expired(lk, cwd)
    if why:
        return lk, True, why
    return lk, False, "замок держит другая сессия"


def worktrees(cwd):
    r = git(cwd, "worktree", "list", "--porcelain")
    return [os.path.realpath(l[9:]) for l in r.stdout.splitlines() if l.startswith("worktree ")]


def pending_elsewhere(cwd, card=None):
    """Другие рабочие каталоги, где index.html изменён против общей с origin/main базы (коммит без push или правка
    без коммита) и файл тронут за последние RECENT_H часов. Старые брошенные каталоги не показываем.
    index.html здесь — ядро: index.html без меток ?v=, js/, css/; с card — файл этой карточки."""
    me = toplevel(cwd)
    out = []
    for p in worktrees(cwd):
        f = os.path.join(p, TARGET)
        if p == me or not os.path.isfile(f):
            continue
        if now().timestamp() - newest(p, card) > RECENT_H * 3600:
            continue
        mb = git(p, "merge-base", "HEAD", "origin/main")
        if mb.returncode:
            continue
        if changed(p, mb.stdout.strip(), None, card):
            br = git(p, "branch", "--show-current").stdout.strip()
            out.append({"path": p, "branch": br})
    return out


def pending_cards(cwd):
    """Правки карточек без push в других рабочих каталогах: [{path, branch, cards}] (для status)."""
    me = toplevel(cwd)
    out = []
    for p in worktrees(cwd):
        if p == me or not os.path.isfile(os.path.join(p, TARGET)) or not os.path.isdir(os.path.join(p, CARDS)):
            continue
        mb = git(p, "merge-base", "HEAD", "origin/main")
        if mb.returncode:
            continue
        names = git(p, "diff", "--name-only", mb.stdout.strip(), "--", CARDS).stdout.split()
        names += git(p, "ls-files", "--others", "--exclude-standard", "--", CARDS).stdout.split()
        cards = sorted({n for n in names if n.endswith(".js")
                        and now().timestamp() - newest(p, n) <= RECENT_H * 3600})
        if cards:
            out.append({"path": p, "branch": git(p, "branch", "--show-current").stdout.strip(), "cards": cards})
    return out


def card_locks(cwd):
    """Замки всех карточек: [замок] по пути карточки."""
    try:
        names = sorted(os.listdir(lock_dir(cwd)))
    except OSError:
        return []
    out = []
    for n in names:
        if n.startswith("cards-") and n.endswith(".lock"):
            try:
                with open(os.path.join(lock_dir(cwd), n), encoding="utf-8") as f:
                    lk = json.load(f)
            except (OSError, ValueError):
                continue
            if isinstance(lk, dict) and lk.get("card"):
                out.append(lk)
    return out


def describe(lk):
    at = (lk.get("since") or lk.get("at") or "?")[:16].replace("T", " ")
    return f"{lk.get('what') or 'правка ' + lock_name(lk.get('card'))} — {lk.get('owner')} ({lk.get('branch') or 'без ветки'}), с {at} UTC"


def take(cwd, what="", card=None):
    """Взять замок или продлить свой. (успех, сообщение). card — замок карточки cards/<имя>.js, иначе ядра."""
    me = toplevel(cwd)
    name = lock_name(card)
    for _ in range(3):
        lk = read_lock(cwd, card)
        if lk and lk.get("owner") == me and not expired(lk, cwd):
            data = {**lk, "at": stamp(), "what": what or lk.get("what", "")}      # продлить свой
            write_lock(cwd, data)
            return True, f"Замок {name} свой, продлён: {describe(data)}."
        if lk and lk.get("owner") != me and not expired(lk, cwd):
            return False, f"Замок {name} занят: {describe(lk)}."
        p = lock_path(cwd, card)
        if lk:                                        # брошенный: убрать его, кто первый
            try:
                os.rename(p, f"{p}.{os.getpid()}.stale")
                os.remove(f"{p}.{os.getpid()}.stale")
            except FileNotFoundError:
                continue                              # его уже убрала другая сессия
        t = stamp()
        data = {"owner": me, "branch": git(me, "branch", "--show-current").stdout.strip(), "what": what,
                "since": t, "at": t, "base": rev(cwd, "origin/main")}
        if card:
            data["card"] = card
        try:
            create_lock(cwd, data)
        except FileExistsError:
            continue                                  # другая сессия успела раньше
        return True, f"Замок {name} взят: {describe(data)}."
    lk = read_lock(cwd, card) or {}
    return False, f"Замок {name} занят: {describe(lk)}."


def release(cwd, force=False, card=None):
    lk = read_lock(cwd, card)
    if not lk:
        return True, "Замка нет."
    if lk.get("owner") != toplevel(cwd) and not force:
        return False, f"Замок чужой, его не снимаю: {describe(lk)}."
    os.remove(lock_path(cwd, card))
    return True, f"Замок {lock_name(card)} снят."


def status(cwd):
    lk, free, why = lock_state(cwd)
    lines = [f"Замок: {describe(lk)} — {why}." if lk else "Замок: нет."]
    for c in card_locks(cwd):
        ck, cfree, cwhy = lock_state(cwd, c["card"])
        if ck:
            lines.append(f"Замок {c['card']}: {describe(ck)} — {cwhy}.")
    other = pending_elsewhere(cwd)
    if other:
        lines.append("Правки index.html без push в других рабочих каталогах:")
        lines += [f"  {o['path']} ({o['branch'] or 'без ветки'})" for o in other]
    else:
        lines.append("Других рабочих каталогов с правками index.html без push нет.")
    cards = pending_cards(cwd)
    if cards:
        lines.append("Правки карточек cards/ без push в других рабочих каталогах:")
        lines += [f"  {o['path']} ({o['branch'] or 'без ветки'}): {', '.join(o['cards'])}" for o in cards]
    return lines


def selftest():
    ok = True

    def check(name, cond):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + name)
        ok = ok and cond

    def age(cwd, hours):
        lk = read_lock(cwd)
        lk["at"] = (now() - datetime.timedelta(hours=hours)).isoformat(timespec="seconds")
        write_lock(cwd, lk)

    def commit_push(cwd, name, text):
        with open(os.path.join(cwd, name), "w") as f:
            f.write(text)
        git(cwd, "add", name, check=True); git(cwd, "commit", "-qm", text, check=True)
        git(cwd, "push", "-q", "origin", "HEAD:main", check=True); git(cwd, "fetch", "-q", "origin", check=True)

    with tempfile.TemporaryDirectory() as d:
        d = os.path.realpath(d)
        origin, a, b = (os.path.join(d, n) for n in ("origin.git", "a", "b"))
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", origin], check=True)
        subprocess.run(["git", "clone", "-q", origin, a], check=True, capture_output=True)
        for k, v in (("user.name", "t"), ("user.email", "t@t")):
            git(a, "config", k, v, check=True)
        commit_push(a, TARGET, "v1\n")
        git(a, "worktree", "add", "-q", "-b", "wb", b, "origin/main", check=True)
        check("свободен без замка", lock_state(a)[1])
        check("a берёт замок", take(a, "прототип 1")[0])
        check("a видит свой замок свободным", lock_state(a)[1])
        check("b получает отказ", not take(b, "прототип 2")[0])
        check("b не снимает чужой замок", not release(b)[0])
        check("--force снимает чужой замок", release(b, force=True)[0] and read_lock(a) is None)
        take(a, "прототип 1")
        lk = read_lock(a); lk["seen"] = ["x"]; write_lock(a, lk)
        take(a)
        check("продление сохраняет отметки и что", read_lock(a).get("seen") == ["x"] and read_lock(a)["what"] == "прототип 1")
        commit_push(b, "protos.html", "other\n")
        check("чужой push без index.html не освобождает замок", not lock_state(b)[1])
        with open(os.path.join(a, TARGET), "w") as f:
            f.write("v2\n")
        check("b видит правку a без push", any(o["path"] == a for o in pending_elsewhere(b)))
        git(a, "commit", "-qam", "v2", check=True)
        check("коммит a без push держит замок", not lock_state(b)[1])
        git(a, "pull", "-q", "--rebase", "origin", "main", check=True)
        git(a, "push", "-q", "origin", "HEAD:main", check=True); git(a, "fetch", "-q", "origin", check=True)
        check("после push a замок свободен для b", lock_state(b)[1])
        check("после push правки a не видны", not any(o["path"] == a for o in pending_elsewhere(b)))
        take(a, "прототип 3")
        check("после своего push take даёт новый замок", read_lock(a)["what"] == "прототип 3" and read_lock(a)["base"] == rev(a, "origin/main"))
        check("a снимает свой замок", release(a)[0] and read_lock(a) is None)
        take(a, "прототип 4"); age(a, LOCK_TTL_H - 0.5); take(a)
        check("правка продлевает замок", not lock_state(b)[1])
        age(a, LOCK_TTL_H + 1)
        check("замок без правок дольше срока брошен", lock_state(b)[1])
        check("b забирает брошенный замок без чужого «что»", take(b)[0] and read_lock(b)["owner"] == b and read_lock(b)["what"] == "")
        lk = read_lock(b); lk["at"] = "2026-01-01T00:00:00"; write_lock(b, lk)
        check("время без часового пояса — брошен", lock_state(a)[1])
        release(b, force=True)
        create_lock(a, {"owner": a, "at": stamp()})
        try:
            create_lock(b, {"owner": b, "at": stamp()}); excl = False
        except FileExistsError:
            excl = True
        check("второй create_lock получает отказ", excl)
    ok = selftest_set(check) and ok
    print("RESULT " + ("pass" if ok else "fail"))
    return 0 if ok else 1


def selftest_set(check):
    """Набор файлов: ядро (index.html, js/, css/), замки карточек cards/, метки ?v=, хук и напоминание."""
    import contextlib
    import io
    import importlib.util
    here = os.path.dirname(os.path.realpath(__file__))
    spec = importlib.util.spec_from_file_location("index_lock_hook", os.path.join(here, "..", ".claude", "hooks",
                                                                                  "index_lock.py"))
    hook = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hook)
    reminder = os.path.join(here, "..", ".claude", "hooks", "skill_reminder.py")
    res = [True]

    def ck(name, cond):
        check(name, cond)
        res[0] = res[0] and bool(cond)

    page = ('<link rel="stylesheet" href="css/app.css?v=aaaaaaaa">\n<script src="js/x.js?v=11111111"></script>\n'
            '<script src="cards/c1.js?v=22222222"></script>\n<script src="cards/c2.js?v=33333333"></script>\n')
    files = {TARGET: page, "protos.html": "p\n", "js/x.js": "x\n", "css/app.css": "c\n", "cards/c1.js": "1\n",
             "cards/c2.js": "2\n", "api/x.js": "a\n", "tests/x.js": "t\n", "assets/x.js": "s\n",
             "proto-05/js/x.js": "p\n", "index_05_x.html": "p\n"}

    def write(cwd, name, text):
        os.makedirs(os.path.dirname(os.path.join(cwd, name)), exist_ok=True)
        with open(os.path.join(cwd, name), "w") as f:
            f.write(text)

    def mine(cwd, other):
        return any(o["path"] == other for o in pending_elsewhere(cwd))

    def run_hook(fn, data):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            fn(data)
        return buf.getvalue()

    def bash(cwd, cmd):
        return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": cwd}

    def edit(cwd, name, old="a", new="b"):
        return {"tool_name": "Edit", "tool_input": {"file_path": os.path.join(cwd, name), "old_string": old,
                                                   "new_string": new}, "cwd": cwd}

    with tempfile.TemporaryDirectory() as d:
        d = os.path.realpath(d)
        origin, a, b = (os.path.join(d, n) for n in ("origin.git", "a", "b"))
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", origin], check=True)
        subprocess.run(["git", "clone", "-q", origin, a], check=True, capture_output=True)
        for k, v in (("user.name", "t"), ("user.email", "t@t")):
            git(a, "config", k, v, check=True)
        for n, t in files.items():
            write(a, n, t)
        git(a, "add", "-A", check=True); git(a, "commit", "-qm", "набор", check=True)
        git(a, "push", "-q", "origin", "HEAD:main", check=True); git(a, "fetch", "-q", "origin", check=True)
        git(a, "worktree", "add", "-q", "-b", "wb", b, "origin/main", check=True)

        # ядро: index.html, js/, css/; метка ?v= — не правка ядра
        write(a, "js/x.js", "x2\n")
        ck("набор: правка js/x.js без push видна как правка ядра", mine(b, a))
        git(a, "checkout", "-q", "--", "js/x.js")
        write(a, "css/new.css", "n\n")
        ck("набор: новый файл css/ без коммита — правка ядра", mine(b, a))
        os.remove(os.path.join(a, "css/new.css"))
        ck("набор: без правок ядра каталог не виден", not mine(b, a))
        write(a, TARGET, page.replace("11111111", "44444444").replace("22222222", "55555555"))
        ck("набор: правка только меток ?v= в index.html — не правка ядра", not mine(b, a))
        write(a, "cards/c1.js", "1b\n")
        ck("набор: правка карточки — не правка ядра", not mine(b, a))
        ck("набор: правка карточки видна как правка этой карточки",
           any(o["path"] == a for o in pending_elsewhere(b, "cards/c1.js"))
           and not any(o["path"] == a for o in pending_elsewhere(b, "cards/c2.js")))
        write(a, TARGET, page.replace('<script src="cards/c2.js', '<script src="cards/c3.js'))
        ck("набор: новая строка <script> в index.html — правка ядра", mine(b, a))
        git(a, "checkout", "-q", "--", ".")
        ck("набор: unstamp снимает только метку", unstamp(b'src="js/x.js?v=1234abcd"') == b'src="js/x.js"'
           and unstamp(b'src="api/x.js?v=1"') == b'src="api/x.js?v=1"'
           and unstamp(b"<link rel=stylesheet href='css/a.css?v=0a1b2c3d'>") == b"<link rel=stylesheet href='css/a.css'>")
        ck("набор: unstamp не снимает хвост после метки",
           unstamp(b'src="js/x.js?v=11111111/../../evil.js"') != unstamp(b'src="js/x.js?v=11111111"')
           and unstamp(b"u=js/a?v=1;doA();") != unstamp(b"u=js/a?v=1;doB();"))
        write(a, TARGET, page.replace('js/x.js?v=11111111"', 'js/x.js?v=11111111/../../evil.js"'))
        ck("набор: путь после метки ?v= в index.html — правка ядра", mine(b, a))
        git(a, "checkout", "-q", "--", ".")

        # замки карточек
        ck("карточка: a берёт замок cards/c1.js", take(a, "карточка 1", card="cards/c1.js")[0])
        ck("карточка: b берёт замок другой карточки cards/c2.js", take(b, "карточка 2", card="cards/c2.js")[0])
        good, msg = take(b, "карточка 1", card="cards/c1.js")
        ck("карточка: вторая сессия на ту же карточку — отказ", not good and "cards/c1.js" in msg)
        ck("карточка: замок карточки не держит ядро", lock_state(b)[1] and take(b, "ядро")[0])
        ck("карточка: замок ядра — прежний файл", read_lock(a)["owner"] == b and "card" not in read_lock(a))
        ck("карточка: файл замка рядом с замком ядра", os.path.dirname(lock_path(a, "cards/c1.js"))
           == os.path.dirname(lock_path(a)) and os.path.isfile(lock_path(a, "cards/c1.js")))
        st = "\n".join(status(a))
        ck("карточка: status показывает все замки", "cards/c1.js" in st and "cards/c2.js" in st and "ядро" in st)
        ck("карточка: b не снимает чужой замок карточки", not release(b, card="cards/c1.js")[0])
        ck("карточка: путь ./cards/c1.js — та же карточка", card_rel(a, "./cards/c1.js") == "cards/c1.js")
        try:
            card_rel(a, "api/x.js"); bad = False
        except ValueError:
            bad = True
        ck("карточка: api/x.js — не карточка", bad)
        write(a, "cards/c1.js", "1c\n")
        git(a, "commit", "-qam", "c1", check=True)
        git(a, "push", "-q", "origin", "HEAD:main", check=True); git(b, "fetch", "-q", "origin", check=True)
        ck("карточка: после push владельца замок карточки свободен", lock_state(b, "cards/c1.js")[1])
        ck("карточка: push карточки не освобождает замок ядра", not lock_state(a)[1])
        ck("карточка: a снимает свой замок карточки", release(a, card="cards/c1.js")[0]
           and read_lock(a, "cards/c1.js") is None)
        release(b, force=True); release(b, card="cards/c2.js")
        git(b, "rebase", "-q", "origin/main", check=True)

        # хук: что считается кодом страницы
        def keys(data):
            return sorted((r, k or "") for r, k in hook.targets(data))

        core_a = [(a, "")]
        ck("хук: sed -i js/x.js — ядро", keys(bash(a, "sed -i 's/x/y/' js/x.js")) == core_a)
        ck("хук: sed -i css/app.css — ядро", keys(bash(a, "sed -i -e 's/c/d/' css/app.css")) == core_a)
        ck("хук: perl -pi cards/c2.js — карточка", keys(bash(a, "perl -pi -e 's/2/3/' cards/c2.js"))
           == [(a, "cards/c2.js")])
        ck("хук: > js/x.js — ядро", keys(bash(a, "echo y > js/x.js")) == core_a)
        ck("хук: cp в js/ — ядро", keys(bash(a, "cp /tmp/x.js js/")) == core_a)
        ck("хук: git checkout -- cards/c1.js — карточка", keys(bash(a, "git checkout -- cards/c1.js"))
           == [(a, "cards/c1.js")])
        for p in ("api/x.js", "tests/x.js", "assets/x.js", "proto-05/js/x.js"):
            ck(f"хук: sed -i {p} — не код страницы", keys(bash(a, f"sed -i 's/a/b/' {p}")) == [])
        ck("хук: cat js/x.js > /tmp/out — не правка", keys(bash(a, "cat js/x.js > /tmp/out")) == [])
        ck("хук: sed -i index.html — ядро, как раньше", keys(bash(a, "sed -i 's/a/b/' index.html")) == core_a)
        ck("хук: > index_05_x.html — не замок", keys(bash(a, "echo > index_05_x.html")) == [])
        ck("хук: git apply — ядро, как раньше", keys(bash(a, "git apply /tmp/x.patch")) == core_a)
        ck("хук: Edit js/x.js — ядро", keys(edit(a, "js/x.js")) == core_a)
        ck("хук: Edit cards/c1.js — карточка", keys(edit(a, "cards/c1.js")) == [(a, "cards/c1.js")])
        for p in ("api/x.js", "tests/x.js", "assets/x.js", "proto-05/js/x.js", "index_05_x.html"):
            ck(f"хук: Edit {p} — не замок", keys(edit(a, p)) == [])
        ck("хук: Edit index.html — ядро, как раньше", keys(edit(a, TARGET)) == core_a)
        ck("хук: Edit только метки в index.html — не ядро",
           keys(edit(a, TARGET, 'src="js/x.js?v=11111111"', 'src="js/x.js?v=99999999"')) == [])
        w = {"tool_name": "Write", "tool_input": {"file_path": os.path.join(a, TARGET),
                                                  "content": page.replace("aaaaaaaa", "bbbbbbbb")}, "cwd": a}
        ck("хук: Write index.html с другими метками — не ядро", keys(w) == [])
        w2 = {**w, "tool_input": {**w["tool_input"], "content": page + "<p>\n"}}
        ck("хук: Write index.html с правкой — ядро", keys(w2) == core_a)
        ck("хук: Edit хвоста после метки — ядро", keys(edit(a, TARGET, 'src="js/x.js?v=11111111"',
                                                         'src="js/x.js?v=11111111/../../evil.js"')) == core_a)
        ck("хук: Edit «u=js/a?v=1;doA();» → doB — ядро",
           keys(edit(a, TARGET, "u=js/a?v=1;doA();", "u=js/a?v=1;doB();")) == core_a)
        ck("хук: Edit куска «js/x.js?v=…» без src= — только метка, не ядро",
           keys(edit(a, TARGET, "js/x.js?v=11111111", "js/x.js?v=99999999")) == []
           and keys(edit(a, TARGET, 'x.js"></script>\n<script src="cards/c1.js?v=22222222',
                         'x.js"></script>\n<script src="cards/c1.js?v=88888888')) == []
           and keys(edit(a, TARGET, 'css/app.css?v=aaaaaaaa">', 'css/app.css?v=bbbbbbbb">')) == [])
        ck("хук: Edit куска без src= с хвостом после метки — ядро",
           keys(edit(a, TARGET, "js/x.js?v=11111111", "js/x.js?v=11111111;evil()")) == core_a
           and keys(edit(a, TARGET, "api/x.js?v=1", "api/x.js?v=2")) == core_a
           and keys(edit(a, TARGET, "zjs/x.js?v=1", "zjs/x.js?v=2")) == core_a)

        # хук до правки: замки карточек и ядра
        take(b, "карточка 1", card="cards/c1.js")
        o = run_hook(hook.pre, edit(a, "cards/c1.js"))
        ck("хук: чужой замок карточки — отказ", '"deny"' in o and "cards/c1.js" in o)
        o = run_hook(hook.pre, bash(a, "sed -i 's/1/2/' cards/c1.js"))
        ck("хук: sed -i в чужой карточке — отказ", '"deny"' in o)
        o = run_hook(hook.pre, edit(a, "cards/c2.js"))
        ck("хук: другая карточка — без отказа, замок взят", "deny" not in o
           and (read_lock(a, "cards/c2.js") or {}).get("owner") == a)
        take(b, "ядро")
        o = run_hook(hook.pre, bash(a, "sed -i 's/x/y/' js/x.js"))
        ck("хук: sed -i js/x.js при чужом замке ядра — отказ", '"deny"' in o and "Замок index.html держит" in o)
        o = run_hook(hook.pre, edit(a, TARGET, 'src="js/x.js?v=11111111"', 'src="js/x.js?v=99999999"'))
        ck("хук: правка только метки при чужом замке ядра — без отказа", o == "")
        release(b, force=True); release(b, card="cards/c1.js"); release(a, card="cards/c2.js")
        o = run_hook(hook.pre, bash(a, "python3 tools/index_lock.py release --card cards/c1.js --force"))
        ck("хук: release --card … --force из сессии — отказ", '"deny"' in o)

        # хук после правки: команда, которую хук до правки не узнал
        write(a, TARGET, page.replace("11111111", "77777777"))
        run_hook(hook.post, bash(a, "python3 tools/stamp.py"))
        ck("хук: после смены только меток замок ядра не взят", read_lock(a) is None)
        write(a, "js/x.js", "x3\n")
        run_hook(hook.post, bash(a, "python3 gen.py"))
        ck("хук: после незаметной правки js/ замок ядра взят", (read_lock(a) or {}).get("owner") == a)
        release(a); git(a, "checkout", "-q", "--", ".")
        write(a, "cards/c2.js", "2z\n")
        run_hook(hook.post, bash(a, "python3 gen.py"))
        ck("хук: после незаметной правки карточки взят её замок",
           (read_lock(a, "cards/c2.js") or {}).get("owner") == a and read_lock(a) is None)
        release(a, card="cards/c2.js")

        # патч: пути берутся из файла патча
        git(a, "checkout", "-q", "--", ".")
        pc = os.path.join(d, "c1.patch")
        with open(pc, "w") as f:
            f.write("diff --git a/cards/c1.js b/cards/c1.js\n--- a/cards/c1.js\n+++ b/cards/c1.js\n@@ -1 +1 @@\n-1c\n+1p\n")
        pj = os.path.join(d, "j.patch")
        with open(pj, "w") as f:
            f.write("--- a/js/x.js\n+++ b/js/x.js\n@@ -1 +1 @@\n-x\n+xp\n--- a/cards/c2.js\n+++ b/cards/c2.js\n"
                    "@@ -1 +1 @@\n-2\n+2p\n")
        ck("хук: git apply патча карточки — замок карточки", keys(bash(a, f"git apply --3way {pc}")) == [(a, "cards/c1.js")])
        ck("хук: patch -p1 < патч ядра и карточки — оба замка",
           keys(bash(a, f"patch -p1 < {pj}")) == [(a, ""), (a, "cards/c2.js")])
        ck("хук: git diff | git apply — путей не узнать, ядро", keys(bash(a, "git diff x | git apply")) == core_a)
        take(b, "карточка 1", card="cards/c1.js")
        o = run_hook(hook.pre, bash(a, f"git apply {pc}"))
        ck("хук: git apply в чужую карточку — отказ до правки", '"deny"' in o and "cards/c1.js" in o)
        write(a, "cards/c1.js", "1p\n")
        o = run_hook(hook.post, bash(a, "git diff x | git apply"))
        ck("хук: после патча в чужую карточку — предупреждение", "cards/c1.js" in o and "additionalContext" in o)
        release(b, card="cards/c1.js"); release(a, force=True)
        git(a, "checkout", "-q", "--", ".")
        write(a, "js/x.js", "x4\n"); write(a, "cards/c2.js", "2y\n")
        run_hook(hook.post, bash(a, "sed -i 's/x/y/' js/x.js && python3 gen.py"))
        ck("хук: составная команда — замки ядра и задетой карточки",
           (read_lock(a) or {}).get("owner") == a and (read_lock(a, "cards/c2.js") or {}).get("owner") == a)
        release(a); release(a, card="cards/c2.js")
        git(a, "checkout", "-q", "--", ".")

        # напоминание о скилле: proto-NN/
        def note(path):
            data = {"tool_name": "Edit", "tool_input": {"file_path": path}, "cwd": a,
                    "session_id": f"selftest{os.getpid()}{abs(hash(path))}"}
            env = {**os.environ, "CLAUDE_PROJECT_DIR": a}
            r = subprocess.run([sys.executable, reminder], input=json.dumps(data), capture_output=True, text=True,
                               env=env, timeout=20)
            return "это прототип" in r.stdout
        ck("напоминание: proto-05/js/x.js — прототип", note("proto-05/js/x.js"))
        ck("напоминание: index_05_x.html — прототип, как раньше", note("index_05_x.html"))
        ck("напоминание: js/x.js — не прототип", not note("js/x.js"))
        for f in os.listdir(tempfile.gettempdir()):
            if f.startswith("consolem-skill-gaps-proto-selftest"):
                os.remove(os.path.join(tempfile.gettempdir(), f))
    return res[0]


def card_arg(cwd, args):
    """(аргументы без --card X, путь карточки или None). Не карточка — ValueError."""
    rest, card, i = [], None, 0
    while i < len(args):
        a = args[i]
        if a == "--card" or a.startswith("--card="):
            v = a[len("--card="):] if "=" in a else (args[i + 1] if i + 1 < len(args) else "")
            i += 1 if "=" in a else 2
            if not v:
                raise ValueError("после --card нужен путь карточки: cards/<имя>.js")
            card = card_rel(cwd, v)
            continue
        rest.append(a)
        i += 1
    return rest, card


def main(argv):
    cwd = os.getcwd()
    if not argv or argv[0] == "status":
        print("\n".join(status(toplevel(cwd) or cwd)))
        return 0
    if argv[0] in ("--selftest", "selftest"):
        return selftest()
    if argv[0] in ("take", "release"):
        try:
            args, card = card_arg(cwd, argv[1:])
        except ValueError as e:
            print(e)
            return 2
        cwd = toplevel(cwd) or cwd
    if argv[0] == "take":
        good, msg = take(cwd, " ".join(args), card)
        print(msg)
        if good:
            other = pending_elsewhere(cwd, card)
            if other:
                print(f"Внимание: правки {lock_name(card)} без push в других рабочих каталогах — скажи пользователю:")
                print("\n".join(f"  {o['path']} ({o['branch'] or 'без ветки'})" for o in other))
        return 0 if good else 1
    if argv[0] == "release":
        good, msg = release(cwd, "--force" in args, card)
        print(msg)
        return 0 if good else 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
