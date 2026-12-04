#!/usr/bin/env python3
"""Замок index.html: одна сессия за раз правит основной макет. Хук PreToolUse и PostToolUse (аргумент `post`).

Основной макет — набор файлов. Замок ядра держит index.html, js/ и css/; у каждой карточки cards/<имя>.js свой
замок (tools/index_lock.py). Ниже «index.html» — ядро или карточка, которую правка задела. Правка index.html, которая
меняет только метки ?v= (tools/stamp.py), замка ядра не требует. Прототипы (index_NN*.html, proto-NN/) и общие
файлы (api/, assets/, tests/) хук не трогает.

До правки index.html (Edit, Write, MultiEdit или команда shell, которая пишет в него):
- замок держит другая живая сессия — отказ: подожди её push или спроси пользователя; идёт rebase или merge —
  вопрос пользователю (свести конфликт своей правки);
- в других рабочих каталогах есть правки index.html без push, о которых пользователь ещё не ответил, — вопрос
  пользователю; замок хук пока не берёт;
- иначе хук берёт свободный замок или продлевает свой.
После правки (инструмент отработал, значит пользователь разрешил):
- хук берёт или продлевает замок и запоминает каталоги, о которых пользователь ответил «да»;
- index.html изменился командой, которую хук до правки не узнал (патч из файла и т. п.), — то же; замок чужой —
  предупреждение в ответе инструмента.
Снять замок «насильно» (`index_lock.py release --force`) может только пользователь в своём терминале: хук
отказывает такой команде сессии.

Логика замка — в tools/index_lock.py. Нет файла или ошибка — хук правке не мешает.
"""
import importlib.util
import json
import os
import re
import shlex
import sys
import time

HERE = os.path.dirname(os.path.realpath(__file__))
TOOL = os.path.join(HERE, "..", "..", "tools", "index_lock.py")

# index.html (но не index_NN_….html) или путь в js/, css/, cards/; путь может начинаться с ./ или каталога.
# Что из найденного — код страницы (а не api/x.js или proto-NN/js/x.js), решает classify по пути от корня.
TARGET = r"(?<![\w.-])(?:[\w./-]*/)?(?:index\.html(?![\w.-])|(?:js|css|cards)/[\w./-]*)"
SEG = r"[^;&|\n]*"                                         # внутри одной команды конвейера
WRITES = [                                                  # на команде, где кавычки обезврежены (bare)
    rf">{{1,2}}\|?\s*['\"]?{TARGET}",                       # > index.html, >> index.html, >| index.html
    rf"\btee\b{SEG}\s['\"]?{TARGET}",                       # … | tee index.html
    rf"\b(?:cp|mv|install|rsync)\b{SEG}\s['\"]?{TARGET}['\"]?\s*(?:$|[;&|\n])",   # cp X index.html
    rf"\bgit\s+checkout\b{SEG}{TARGET}",                    # git checkout … -- index.html
    rf"\bgit\s+restore\b(?!{SEG}--staged(?!{SEG}(?:--worktree|-W\b))){SEG}{TARGET}",   # не только --staged
]
PATCHERS = r"\bgit\s+(?:apply|am|merge-file)\b|(?:^|[;&|\n(]\s*)patch\b"      # могут задеть index.html всегда
INPLACE = r"(?:^|[;&|\n(]\s*)(?:sudo\s+)?(?:sed|perl)\b" + SEG + r"\s-\w*i"     # sed -i, perl -pi
PYWRITE = rf"['\"]{TARGET}['\"]\s*\)\s*\.write_(?:text|bytes)|open\s*\(\s*['\"]{TARGET}['\"]\s*,\s*['\"][wa+]"
FORCE = r"(?:^|[;&|\n(]\s*)(?:python3?\s+)?\S*index_lock\.py\s+release\b" + SEG + r"--force"


def load_tool():
    spec = importlib.util.spec_from_file_location("index_lock", os.path.realpath(TOOL))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def bare(cmd):
    """Команда, где внутри кавычек ; & | < > заменены: скрипт sed или текст коммита не режут команду на части."""
    out, q = [], None
    for c in cmd:
        if q:
            if c == q:
                q = None
            elif c in ";&|<>\n":
                c = "_"
        elif c in "'\"":
            q = c
        out.append(c)
    return "".join(out)


def root_of(path):
    """Каталог consolem, где лежит этот index.html (рядом protos.html), или None."""
    d = os.path.dirname(path)
    return d if os.path.basename(path) == "index.html" and os.path.isfile(os.path.join(d, "protos.html")) else None


def cwd_root(cwd):
    """Корень consolem для cwd (cwd может быть подкаталогом)."""
    d = os.path.realpath(cwd)
    while True:
        if os.path.isfile(os.path.join(d, "protos.html")) and os.path.isfile(os.path.join(d, "index.html")):
            return d
        up = os.path.dirname(d)
        if up == d:
            return None
        d = up


def classify(path):
    """(корень consolem, ключ замка) для пути: ключ None — ядро (index.html, js/, css/), «cards/x.js» — карточка.
    Не код страницы (прототип, api/, tests/, assets/, путь вне consolem) — None."""
    p = os.path.realpath(path)
    if os.path.basename(p) == "index.html":
        d = root_of(p)
        return (d, None) if d else None
    r = cwd_root(os.path.dirname(p))
    if not r:
        return None
    rel = os.path.relpath(p, r).replace(os.sep, "/")
    if rel in ("js", "css") or rel.startswith(("js/", "css/")):
        return r, None
    if re.fullmatch(r"cards/[^/].*\.js", rel):
        return r, rel
    return None


def stamp_only(data, root, post):
    """Правка инструментом Edit, MultiEdit или Write меняет в index.html только метки ?v= (tools/stamp.py)."""
    il = load_tool()
    tool = data.get("tool_name")
    inp = data.get("tool_input") or {}
    enc = lambda s: s.encode("utf-8") if isinstance(s, str) else None
    if tool == "Edit":
        pairs = [(inp.get("old_string"), inp.get("new_string"))]
    elif tool == "MultiEdit":
        pairs = [(e.get("old_string"), e.get("new_string")) for e in inp.get("edits") or [] if isinstance(e, dict)]
    elif tool == "Write":
        if post:                                      # файл уже записан: сравнить с HEAD
            return not il.changed(root, "HEAD")
        old = il.page_bytes(root, None)
        new = enc(inp.get("content"))
        return old is not None and new is not None and il.unstamp(old) == il.unstamp(new)
    else:
        return False
    if not pairs:
        return False
    for o, n in pairs:
        o, n = enc(o), enc(n)
        if o is None or n is None or il.unstamp_piece(o) != il.unstamp_piece(n):
            return False
    return True


PATCH_PATH = re.compile(r"^(?:\+\+\+|---) (\S+)|^diff --git (\S+) (\S+)|^(?:rename|copy) (?:from|to) (\S+)", re.M)


def patch_keys(cmd, cwd):
    """Ключи замков по путям из файлов патча в команде (git apply, git am, patch): [(корень, ключ)].
    None — файла патча нет или путей в нём не узнать (патч из конвейера и т. п.)."""
    root = cwd_root(cwd)
    if not root:
        return None
    try:
        words = shlex.split(cmd, comments=False)
    except ValueError:
        words = cmd.split()
    paths = []
    for w in words:
        w = w.split("=", 1)[1] if w.startswith("-") and "=" in w else w      # --input=x.patch
        f = os.path.join(cwd, w)
        if w.startswith("-") or not os.path.isfile(f) or os.path.getsize(f) > 50_000_000:
            continue
        try:
            with open(f, encoding="utf-8", errors="replace") as fh:
                text = fh.read()
        except OSError:
            continue
        found = [p for m in PATCH_PATH.finditer(text) for p in m.groups() if p and p != "/dev/null"]
        if not found:
            continue                                      # не патч: сам скрипт, каталог и т. п.
        paths += found
    if not paths:
        return None
    out = []
    for p in paths:
        p = p.strip('"')
        for rel in (p, p.split("/", 1)[1] if "/" in p else ""):    # как есть и без a/, b/ (patch -p1)
            c = classify(os.path.join(root, rel)) if rel else None
            if c and c not in out:
                out.append(c)
    return out


def targets(data, post=False):
    """[(каталог, ключ замка)] для правки кода страницы основного макета: ключ None — ядро, «cards/x.js» —
    карточка. Пусто — правка замка не требует."""
    tool = data.get("tool_name") or ""
    inp = data.get("tool_input") or {}
    cwd = data.get("cwd") or os.getcwd()
    if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
        p = inp.get("file_path") or inp.get("notebook_path") or ""
        if not isinstance(p, str) or not p:
            return []
        p = os.path.realpath(os.path.join(cwd, p))
        c = classify(p)
        if not c:
            return []
        if c[1] is None and os.path.basename(p) == "index.html" and stamp_only(data, c[0], post):
            return []
        return [c]
    if tool != "Bash":
        return []
    cmd = inp.get("command") or ""
    if not isinstance(cmd, str) or not cmd:
        return []
    b = bare(cmd)
    hit = any(re.search(w, b) for w in WRITES) or re.search(PYWRITE, cmd)
    hit = hit or (re.search(INPLACE, b) and re.search(TARGET, cmd))
    patcher = re.search(PATCHERS, b)
    if not (hit or patcher):
        return []
    out, lost = [], False
    for m in re.finditer(TARGET, cmd):                    # пути из команды, от cwd
        c = classify(os.path.join(cwd, m.group(0)))
        if c and c not in out:
            out.append(c)
        lost = lost or (not c and m.group(0).endswith("index.html"))
    if patcher:                                           # пути из файла патча; не узнать — ядро, как раньше
        pk = patch_keys(cmd, cwd)
        if pk is None:
            lost = True
        else:
            out += [c for c in pk if c not in out]
    if lost:                                              # index.html не там или патч без путей — ядро каталога
        d = next((r for r, k in out), None) or cwd_root(cwd)
        if d and (d, None) not in out:
            out.append((d, None))
    return [c for c in out if c[0]]


def recent(root):
    """[(каталог, ключ)] для кода страницы, который команда только что изменила против HEAD (мимо хука до правки)."""
    il = load_tool()
    out = []
    if time.time() - il.newest(root) < 120 and il.changed(root, "HEAD"):
        out.append((root, None))
    cards = os.path.join(root, "cards")
    for dp, dn, fn in os.walk(cards) if os.path.isdir(cards) else ():
        for f in fn:
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, root).replace(os.sep, "/")
            if f.endswith(".js") and time.time() - os.path.getmtime(p) < 120 and il.changed(root, "HEAD", None, rel):
                out.append((root, rel))
    return out


def in_merge(d):
    """Идёт rebase, merge или cherry-pick: index.html правят, чтобы свести конфликт."""
    il = load_tool()
    for name in ("rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD"):
        r = il.git(d, "rev-parse", "--git-path", name)
        p = r.stdout.strip()
        if r.returncode == 0 and os.path.exists(p if os.path.isabs(p) else os.path.join(d, p)):
            return True
    return False


def out(event, **kw):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, **kw}}, ensure_ascii=False))


def busy_text(il, lk, card=None):
    name = il.lock_name(card)
    force = f"release --card {card} --force" if card else "release --force"
    return (f"Замок {name} держит другая сессия: {il.describe(lk)}. Правку {name} не делай другим путём. "
            "Подожди её push (потом `git fetch origin && git rebase origin/main`) или спроси пользователя; снять "
            f"замок может только он (`python3 tools/index_lock.py {force}` в своём терминале). Пока "
            "работай в прототипе.")


def pre(data):
    inp = data.get("tool_input") or {}
    if data.get("tool_name") == "Bash" and re.search(FORCE, bare(str(inp.get("command", "")))):
        out("PreToolUse", permissionDecision="deny", permissionDecisionReason=(
            "Снять чужой замок index.html (`--force`) может только пользователь в своём терминале. Скажи "
            "пользователю, кто держит замок (`python3 tools/index_lock.py status`), и жди его решения."))
        return
    ts = targets(data)
    if not ts:
        return
    il = load_tool()
    asks = []
    for d, card in ts:
        name = il.lock_name(card)
        lk, free, why = il.lock_state(d, card)
        if not free:
            if in_merge(d):
                out("PreToolUse", permissionDecision="ask", permissionDecisionReason=(
                    f"Идёт rebase или merge, а замок {name} у другой сессии: {il.describe(lk)}. Правка сводит "
                    "конфликт? Разрешить её здесь?"))
            else:
                out("PreToolUse", permissionDecision="deny", permissionDecisionReason=busy_text(il, lk, card))
            return
        seen = set((lk or {}).get("seen") or []) if lk and lk.get("owner") == il.toplevel(d) else set()
        new = [o for o in il.pending_elsewhere(d, card) if o["path"] not in seen]
        if new:
            names = "; ".join(f"{o['path']} ({o['branch'] or 'без ветки'})" for o in new)
            asks.append(f"В других рабочих каталогах есть правки {name} без push: {names}.")
    if asks:
        out("PreToolUse", permissionDecision="ask", permissionDecisionReason=(
            " ".join(asks) + " Возможно, там другая сессия "
            "переносит в основной. Разрешить правку здесь? Тогда эта сессия возьмёт замок, а обе правки сведёт "
            "rebase."))
        return
    for d, card in ts:
        il.take(d, card=card)


def post(data):
    ts = targets(data, post=True)
    known = set(ts)                                        # о них спрашивали до правки
    if data.get("tool_name") == "Bash":
        r = cwd_root(data.get("cwd") or os.getcwd())
        if r:                                              # команда могла тронуть и то, чего хук до правки не узнал
            ts += [c for c in recent(r) if c not in ts]
    if not ts:
        return
    il = load_tool()
    for d, card in ts:
        name = il.lock_name(card)
        lk, free, why = il.lock_state(d, card)
        if not free:
            if not in_merge(d):
                out("PostToolUse", additionalContext=(
                    f"Эта команда изменила {name}, а замок держит другая сессия: " + il.describe(lk) + ". Дальше "
                    f"{name} не правь и ничего не возвращай сам: скажи пользователю, что изменилось, и жди его "
                    "решения."))
            return
    for d, card in ts:
        ok, msg = il.take(d, card=card)
        if ok and (d, card) in known:                      # пользователь ответил «да» на вопрос до правки
            lk = il.read_lock(d, card) or {}
            seen = set(lk.get("seen") or []) | {o["path"] for o in il.pending_elsewhere(d, card)}
            if seen != set(lk.get("seen") or []):
                il.write_lock(d, {**lk, "seen": sorted(seen), **({"card": card} if card else {})})


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    if isinstance(data, dict):
        (post if sys.argv[1:] == ["post"] else pre)(data)


if __name__ == "__main__":
    try:
        main()
    except Exception:  # хук не должен мешать правке
        pass
