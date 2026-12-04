#!/usr/bin/env python3
"""Метки ?v= в index.html основного набора ставит этот хук (tools/stamp.py). PostToolUse (аргумент `post`) и
PreToolUse перед коммитом (аргумент `pre`).

После правки (post):
- Edit, Write, MultiEdit файла js/, css/, cards/ или index.html основного набора — метки в index.html того корня
  consolem, где лежит файл (корень ищется по пути правки, а не по каталогу сессии);
- команда shell — метки в корне её каталога и в корнях путей js/, css/, cards/ из команды: git apply, split.py,
  git checkout, sed -i, rebase и pull меняют файлы в обход Edit. Метки свежие — хук ничего не пишет.
Пишет только tools/stamp.py и только метки: остальной текст, порядок и переводы строк те же. Маркеры конфликта
в index.html: стороны равны без ?v= — stamp.py берёт одну и ставит метки заново; иначе файл не меняется, а хук
говорит «сведи руками».

Перед коммитом (pre, команда shell): git commit (-a, -am, --amend, пути), цепочка `git add … && git commit …`,
`git rebase --continue` (и merge, cherry-pick, revert --continue). Метки сверяются с файлами, которые попадут в
коммит: из индекса git, а при -a и после git add в той же цепочке — из рабочего каталога. Устарели — хук
обновляет index.html (stamp.py) и отказывает: `git add index.html` и повторить коммит.

Прототипы (index_NN*.html, proto-NN/), api/, assets/, tests/ хук не трогает. Без набора (index.html цельный) —
ничего не делает. Нет файла, ошибка — правке не мешает. Коммиты из терминала хук не видит: их страхует отказ
check_ui (check_set → устаревшая метка).
"""
import contextlib
import fnmatch
import importlib.util
import io
import json
import os
import re
import shlex
import subprocess
import sys

CODE = r"(?<![\w.-])(?:[\w./-]*/)?(?:index\.html(?![\w.-])|(?:js|css|cards)/[\w./-]*)"
SEP = re.compile(r"&&|\|\||[;|\n]")
VALUE_SHORT = "mFCct"                                        # короткие ключи git commit со значением
VALUE_LONG = {"--message", "--file", "--reuse-message", "--reedit-message", "--template", "--author", "--date",
              "--cleanup", "--fixup", "--squash", "--trailer", "--pathspec-from-file"}
CONTINUE = {"rebase", "merge", "cherry-pick", "revert", "am"}


def git_env():
    env = dict(os.environ)
    n = int(env.get("GIT_CONFIG_COUNT") or 0)
    env.update({"GIT_CONFIG_COUNT": str(n + 1), "GIT_CONFIG_KEY_%d" % n: "safe.directory", "GIT_CONFIG_VALUE_%d" % n: "*"})
    return env


def git(root, *args):
    return subprocess.run(["git", "-C", root, *args], capture_output=True, timeout=20, env=git_env())


def cwd_root(cwd):
    """Корень consolem (index.html и protos.html рядом) для каталога cwd или его родителя; нет — None."""
    d = os.path.realpath(cwd)
    while True:
        if os.path.isfile(os.path.join(d, "protos.html")) and os.path.isfile(os.path.join(d, "index.html")):
            return d
        up = os.path.dirname(d)
        if up == d:
            return None
        d = up


def path_root(path):
    """Корень consolem, если path — index.html, js/, css/ или cards/ его основного набора; иначе None."""
    p = os.path.realpath(path)
    r = cwd_root(os.path.dirname(p))
    if not r:
        return None
    rel = os.path.relpath(p, r).replace(os.sep, "/")
    return r if rel == "index.html" or re.match(r"(?:js|css|cards)/", rel) else None


def stamp_mod(root):
    """tools/stamp.py корня (его page_set, split — рядом). Нет — None."""
    tools = os.path.join(root, "tools")
    if not os.path.isfile(os.path.join(tools, "stamp.py")):
        return None
    if tools not in sys.path:
        sys.path.insert(0, tools)                            # page_set, split — по имени, из tools/ корня
    name = "consolem_stamp_" + re.sub(r"\W", "_", root)    # имя хука то же («stamp»): грузим по пути
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, os.path.join(tools, "stamp.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        sys.modules[name] = mod
    return sys.modules[name]


def out(event, **kw):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, **kw}}, ensure_ascii=False))


def read_text(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def restamp(root):
    """Поставить метки в index.html корня: (что сказать сессии) или None."""
    st = stamp_mod(root)
    page = os.path.join(root, "index.html")
    if not st:
        return None
    text = read_text(page)
    if not st.page_set.code_tags(text):
        return None                                          # цельный index.html
    if not st.has_conflict(text):
        try:
            if not st.stale(page):
                return None
        except st.page_set.PageSetError as e:
            return "Хук меток: %s" % e
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = st.main([page])
    msg = buf.getvalue().strip()
    if code:
        return "Хук меток не поставил метки в %s: %s" % (page, msg)
    return ("Хук меток обновил метки ?v= в %s (tools/stamp.py: %s). Перечитай index.html перед правкой; в коммит — "
            "вместе с index.html." % (page, msg))


def post(data):
    tool = data.get("tool_name") or ""
    inp = data.get("tool_input") or {}
    cwd = data.get("cwd") or os.getcwd()
    roots = []
    if tool in ("Edit", "Write", "MultiEdit"):
        p = inp.get("file_path")
        if isinstance(p, str) and p:
            r = path_root(os.path.join(cwd, p))
            if r:
                roots.append(r)
    elif tool == "Bash":
        cmd = inp.get("command") or ""
        r = cwd_root(cwd)
        if r:
            roots.append(r)
        for m in re.finditer(CODE, cmd if isinstance(cmd, str) else ""):
            r = path_root(os.path.join(cwd, m.group(0)))
            if r and r not in roots:
                roots.append(r)
    msgs = [m for m in (restamp(r) for r in roots) if m]
    if msgs:
        out("PostToolUse", additionalContext=" ".join(msgs))


def bare(cmd):
    """Команда, где внутри кавычек разделители ; & | и перевод строки заменены: текст коммита не режет команду."""
    res, q = [], None
    for c in cmd:
        if q:
            if c == q:
                q = None
            elif c in ";&|\n":
                c = "_"
        elif c in "'\"":
            q = c
        res.append(c)
    return "".join(res)


def commit_plan(cmd, cwd):
    """Что попадёт в коммит: {"root", "all", "adds"} — adds: список путей от корня, «*» — всё. Не коммит — None."""
    adds, plan = [], None
    for seg in SEP.split(bare(cmd)):
        try:
            w = shlex.split(seg)
        except ValueError:
            w = seg.split()
        while w and re.match(r"^\w+=", w[0]):                # GIT_EDITOR=true git …
            w = w[1:]
        if not w:
            continue
        if w[0] == "cd" and len(w) > 1:
            cwd = os.path.join(cwd, os.path.expanduser(w[1]))
            continue
        if w[0] != "git":
            continue
        i, gcwd = 1, cwd
        while i < len(w) and w[i].startswith("-"):           # git -C dir, -c k=v, --no-pager …
            if w[i] in ("-C", "-c") and i + 1 < len(w):
                if w[i] == "-C":
                    gcwd = os.path.join(gcwd, w[i + 1])
                i += 2
            else:
                i += 1
        if i >= len(w):
            continue
        sub, args = w[i], w[i + 1:]
        root = cwd_root(gcwd)
        if not root:
            continue

        def rel(p):
            return os.path.relpath(os.path.realpath(os.path.join(gcwd, p)), root).replace(os.sep, "/")
        if sub == "add":
            if any(a in ("-A", "--all", "-u", "--update") for a in args):
                adds.append("*")
            adds += [rel(a) for a in args if not a.startswith("-")]
        elif sub == "commit":
            al, k = False, 0
            while k < len(args):
                a = args[k]
                if a == "--":
                    adds += [rel(x) for x in args[k + 1:]]
                    break
                if a == "--all":
                    al = True
                elif a.startswith("--"):
                    if a in VALUE_LONG:
                        k += 1
                elif a.startswith("-") and len(a) > 1:
                    for j, ch in enumerate(a[1:]):
                        if ch == "a":
                            al = True
                        if ch in VALUE_SHORT:
                            if j == len(a) - 2:
                                k += 1                       # значение — следующее слово
                            break
                else:
                    adds.append(rel(a))                      # git commit ПУТЬ — из рабочего каталога
                k += 1
            plan = {"root": root, "all": al, "adds": list(adds)}
        elif sub in CONTINUE and "--continue" in args:
            plan = {"root": root, "all": False, "adds": list(adds)}
    return plan


def pre_commit(plan):
    """Отказ перед коммитом: текст причины или None."""
    root = plan["root"]
    st = stamp_mod(root)
    if not st:
        return None
    page = os.path.join(root, "index.html")
    if not st.page_set.code_tags(read_text(page)):
        return None                                          # цельный index.html

    def tracked(rel):
        return git(root, "ls-files", "--error-unmatch", "--", rel).returncode == 0

    def from_wt(rel):
        if any(a == "*" or a == "." or rel == a or rel.startswith(a.rstrip("/") + "/") or fnmatch.fnmatch(rel, a)
               for a in plan["adds"]):
            return True
        return plan["all"] and tracked(rel)

    def wt(rel):
        p = os.path.join(root, rel)
        if not os.path.isfile(p):
            return None
        with open(p, "rb") as f:
            return f.read()

    def idx(rel):
        r = git(root, "show", ":" + rel)
        return r.stdout if r.returncode == 0 else None

    def read(rel):
        return wt(rel) if from_wt(rel) else idx(rel)

    raw = read("index.html")
    if raw is None:
        return None
    html = raw.decode("utf-8", "replace")
    if st.has_conflict(html):
        msg = restamp(root) or ""
        return ("В index.html, который уходит в коммит, маркеры конфликта. %s Сведи конфликт (если он только в "
                "метках — его снял tools/stamp.py), затем `git add index.html` и повтори." % msg).strip()
    try:
        _, changes = st.stamped(page, html, read=read)
    except st.page_set.PageSetError as e:
        return "Метки ?v= перед коммитом не сверить: %s. Добавь файл в коммит (git add) или убери тег." % e
    if not changes:
        return None
    restamp(root)
    lines = ["Метки ?v= в index.html коммита устарели: " + ", ".join(
        "%s (%s, нужна ?v=%s)" % (r, "?v=" + o if o else "нет метки", n) for r, o, n in changes) + "."]
    lines.append("Хук обновил метки в index.html (tools/stamp.py). Сделай `git add index.html` и повтори коммит.")
    differ = [r for r, _, _ in changes if not from_wt(r) and wt(r) != idx(r)]
    if differ:
        lines.append("В индексе не то, что в рабочем каталоге: %s — `git add %s` (метки ставятся по рабочим файлам)."
                     % (", ".join(differ), " ".join(differ)))
    return " ".join(lines)


def pre(data):
    if data.get("tool_name") != "Bash":
        return
    inp = data.get("tool_input") or {}
    cmd = inp.get("command") or ""
    if not isinstance(cmd, str) or "git" not in cmd:
        return
    plan = commit_plan(cmd, data.get("cwd") or os.getcwd())
    if not plan:
        return
    why = pre_commit(plan)
    if why:
        out("PreToolUse", permissionDecision="deny", permissionDecisionReason=why)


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
