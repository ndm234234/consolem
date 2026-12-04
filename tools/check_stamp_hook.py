#!/usr/bin/env python3
"""Проверка хука меток .claude/hooks/stamp.py во временных git-репозиториях (CONSOLEM_TMP).

Что требуется (docs/split-plan.md, раздел 9; волна исправлений этапа 3, I6):
  - после правки js/, css/, cards/ основного набора (Edit, Write, MultiEdit) и после команд shell, которые
    меняют их в обход Edit, хук ставит метки ?v= в index.html того корня consolem, где лежит изменённый
    файл (по пути правки, не по каталогу сессии); proto-NN/, api/, assets/ и страницы прототипов не трогает;
  - правка — только метки: переводы строк, порядок и остальной текст те же; повтор безвреден;
  - маркеры конфликта только в метках — снимаются (tools/stamp.py), конфликт не только в метках — файл не
    меняется, хук говорит об этом;
  - перед git commit (и -a/-am, --amend, цепочки git add … && git commit …, git rebase --continue) метки
    сверяются с файлами, которые попадут в коммит (индекс git, а не рабочий каталог); устарели — хук
    обновляет index.html и отказывает с подсказкой git add index.html;
  - без набора (index.html цельный) хук ничего не делает; ошибка хука правке не мешает.

Запуск из корня репозитория:
  python3 tools/check_stamp_hook.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOOK = os.path.join(ROOT, ".claude", "hooks", "stamp.py")
SETTINGS = os.path.join(ROOT, ".claude", "settings.json")
TMP = os.environ.get("CONSOLEM_TMP") or None
GIT_ENV = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
_n = int(GIT_ENV.get("GIT_CONFIG_COUNT") or 0)
GIT_ENV.update({"GIT_CONFIG_COUNT": str(_n + 1), "GIT_CONFIG_KEY_%d" % _n: "safe.directory", "GIT_CONFIG_VALUE_%d" % _n: "*"})
failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def put(d, rel, text, nl="\n"):
    p = os.path.join(d, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline=nl) as f:
        f.write(text)


def get(d, rel):
    with open(os.path.join(d, rel), "rb") as f:
        return f.read().decode("utf-8")


def git(d, *args):
    r = subprocess.run(["git", "-C", d, *args], capture_output=True, text=True, env=GIT_ENV, timeout=60)
    return r.returncode, r.stdout + r.stderr


def hook(mode, data):
    """Запуск хука, как его зовёт Claude Code: JSON на stdin. (код, stdout, разобранный JSON или None)."""
    r = subprocess.run([sys.executable, HOOK, mode], input=json.dumps(data) if isinstance(data, dict) else data,
                       capture_output=True, text=True, env=GIT_ENV, timeout=60)
    try:
        js = json.loads(r.stdout) if r.stdout.strip() else None
    except ValueError:
        js = None
    return r.returncode, r.stdout, js


def edit(cwd, path, tool="Edit"):
    return {"tool_name": tool, "tool_input": {"file_path": path, "old_string": "a", "new_string": "b"}, "cwd": cwd}


def bash(cwd, cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": cwd}


def denied(js):
    return bool(js) and js.get("hookSpecificOutput", {}).get("permissionDecision") == "deny"


def reason(js):
    return (js or {}).get("hookSpecificOutput", {}).get("permissionDecisionReason", "")


HTML = ('<!DOCTYPE html>\n<html><head>\n<link rel="stylesheet" href="css/app.css">\n</head><body>\n'
        '<script src="api/x.js"></script>\n<script src="js/a.js"></script>\n<script src="js/b.js"></script>\n'
        '<script src="cards/c.js"></script>\n<script src="assets/i.js"></script>\n</body></html>\n')
FILES = {"protos.html": "p\n", "css/app.css": "body{}\n", "js/a.js": "var a = 1;\n", "js/b.js": "var b = 1;\n",
         "cards/c.js": "var c = 1;\n", "api/x.js": "var x;\n", "assets/i.js": "var i;\n",
         "proto-05/js/a.js": "var a = 5;\n", "index_05_x.html": HTML.replace("js/a.js", "proto-05/js/a.js")}


def repo(base, name, html=HTML, nl="\n"):
    """Корень consolem с набором и инструментами tools/ (stamp.py и что он импортирует), один коммит."""
    d = os.path.join(base, name)
    os.makedirs(os.path.join(d, "tools"))
    for f in ("stamp.py", "page_set.py", "split.py", "outline.py"):
        shutil.copy(os.path.join(ROOT, "tools", f), os.path.join(d, "tools", f))
    for rel, t in FILES.items():
        put(d, rel, t)
    put(d, "index.html", html, nl)
    git(d, "init", "-q")
    stamp(d)
    git(d, "add", "-A")
    git(d, "commit", "-qm", "набор")
    return d


def stamp(d):
    return subprocess.run([sys.executable, os.path.join(d, "tools", "stamp.py"), os.path.join(d, "index.html")],
                          capture_output=True, text=True, cwd=d)


def fresh(d):
    r = subprocess.run([sys.executable, os.path.join(d, "tools", "stamp.py"), os.path.join(d, "index.html"), "--check"],
                       capture_output=True, text=True, cwd=d)
    return r.returncode == 0


def bare(t):
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import split
    return split.bare_stamps(t)


ok(os.path.isfile(HOOK), "хук .claude/hooks/stamp.py есть")
if not os.path.isfile(HOOK):
    print("\nне прошло: %d" % failed)
    sys.exit(1)

with tempfile.TemporaryDirectory(prefix="check-stamp-hook-", dir=TMP) as base:
    a = repo(base, "a")
    b = repo(base, "b")
    sub = os.path.join(a, "docs")
    os.makedirs(sub)

    # ── после правки: метки в index.html своего корня ──
    put(a, "js/a.js", "var a = 2;\n")
    before = get(a, "index.html")
    c, out, js = hook("post", edit(a, os.path.join(a, "js/a.js")))
    after = get(a, "index.html")
    ok(c == 0 and after != before and fresh(a), "Edit js/a.js: метки обновлены (%s)" % out.strip())
    ok(bare(after) == bare(before), "Edit js/a.js: в index.html изменились только метки")
    ok(js and "index.html" in json.dumps(js, ensure_ascii=False), "Edit js/a.js: хук говорит, что index.html обновлён")
    c, out, js = hook("post", edit(a, os.path.join(a, "js/a.js")))
    ok(c == 0 and get(a, "index.html") == after and not out.strip(), "повтор после той же правки: ничего не меняет и молчит")
    for rel in ("css/app.css", "cards/c.js"):
        put(a, rel, get(a, rel) + "/* правка */\n")
        hook("post", edit(a, os.path.join(a, rel), "Write"))
        ok(fresh(a), "Write %s: метки обновлены" % rel)
    put(a, "js/b.js", "var b = 2;\n")
    hook("post", {"tool_name": "MultiEdit", "tool_input": {"file_path": "js/b.js", "edits": []}, "cwd": a})
    ok(fresh(a), "MultiEdit js/b.js (путь от cwd): метки обновлены")

    # другой корень: правка файла корня b из сессии в корне a — метки в b, a не трогается
    put(b, "js/a.js", "var a = 3;\n")
    a_html = get(a, "index.html")
    hook("post", edit(a, os.path.join(b, "js/a.js")))
    ok(fresh(b) and get(a, "index.html") == a_html, "правка js/ корня b из сессии в корне a: метки в b, a не тронут")

    # не код основного набора — index.html не трогается
    put(a, "js/a.js", "var a = 4;\n")         # метка стала устаревшей, но правка не про набор
    stale = get(a, "index.html")
    for rel in ("proto-05/js/a.js", "api/x.js", "assets/i.js", "index_05_x.html", "docs/x.md"):
        put(a, rel, "// правка\n")
        hook("post", edit(a, os.path.join(a, rel)))
        ok(get(a, "index.html") == stale, "Edit %s: index.html не тронут" % rel)
    proto_page = get(a, "index_05_x.html")
    hook("post", edit(a, os.path.join(a, "js/a.js")))
    ok(fresh(a) and get(a, "index_05_x.html") == proto_page, "страница прототипа не получает меток")

    # shell в обход Edit: sed -i, git apply, git checkout, split.py — после команды метки свежие
    for cmd in ("sed -i 's/4/5/' js/a.js", "git apply /tmp/x.patch", "git checkout -- js/b.js", "python3 tools/split.py index.html --out ."):
        put(a, "js/a.js", "var a = %d;\n" % (len(cmd)))
        hook("post", bash(a, cmd))
        ok(fresh(a), "после «%s»: метки свежие" % cmd)
    put(a, "js/a.js", "var a = 6;\n")
    hook("post", bash(sub, "git pull --rebase"))
    ok(fresh(a), "команда из подкаталога (docs/): корень найден, метки свежие")
    h = get(a, "index.html")
    hook("post", bash(a, "ls"))
    ok(get(a, "index.html") == h, "команда без изменений — index.html тот же")

    # переводы строк CRLF и остальной текст — как были
    w = repo(base, "crlf", HTML, "\r\n")
    put(w, "js/a.js", "var a = 7;\n")
    raw0 = open(os.path.join(w, "index.html"), "rb").read()
    hook("post", edit(w, os.path.join(w, "js/a.js")))
    raw = open(os.path.join(w, "index.html"), "rb").read()
    ok(fresh(w) and raw.count(b"\r\n") == raw0.count(b"\r\n") and raw != raw0, "CRLF в index.html остаются CRLF")

    # маркеры конфликта: только в метках — сняты; не только — файл не меняется, хук говорит
    good = get(a, "index.html")
    tag = [ln for ln in good.split("\n") if 'src="js/a.js' in ln][0]
    put(a, "index.html", good.replace(tag + "\n", "<<<<<<< HEAD\n%s\n=======\n%s\n>>>>>>> 123 (x)\n"
                                      % (tag, tag.replace("?v=", "?v=0"))))
    hook("post", edit(a, os.path.join(a, "js/a.js")))
    got = get(a, "index.html")
    ok("<<<<<<<" not in got and fresh(a), "конфликт только в метках: снят, метки свежие")
    badc = good.replace(tag + "\n", "<<<<<<< HEAD\n%s\n=======\n%s\n<p>другое</p>\n>>>>>>> 123 (x)\n" % (tag, tag))
    put(a, "index.html", badc)
    c, out, js = hook("post", edit(a, os.path.join(a, "js/a.js")))
    ok(get(a, "index.html") == badc and "не только в метках" in out, "конфликт не только в метках: файл не изменён, хук говорит (%s)" % out.strip()[:200])
    put(a, "index.html", good)

    # ── перед коммитом: метки сверяются с индексом ──
    git(a, "add", "-A")
    git(a, "commit", "-qm", "свежие метки")
    c, out, js = hook("pre", bash(a, "git commit -m 'без правок'"))
    ok(c == 0 and not denied(js), "git commit при свежих метках: без отказа")

    put(a, "js/a.js", "var a = 8;\n")       # правка мимо хука, метка устарела
    git(a, "add", "js/a.js")
    c, out, js = hook("pre", bash(a, "git commit -m 'правка'"))
    ok(denied(js) and "git add index.html" in reason(js), "git commit с устаревшей меткой в индексе: отказ с подсказкой git add index.html")
    ok(fresh(a), "отказ коммита: хук обновил index.html в рабочем каталоге")
    c, out, js = hook("pre", bash(a, "git commit -m 'правка'"))
    ok(denied(js), "index.html обновлён, но не добавлен в индекс: снова отказ (сверка — по индексу)")
    git(a, "add", "index.html")
    c, out, js = hook("pre", bash(a, "git commit -m 'правка'"))
    ok(not denied(js), "после git add index.html: без отказа")
    git(a, "commit", "-qm", "правка")

    # частично в индексе: рабочий js/a.js новее индекса — метка по рабочему не годится для коммита
    put(a, "js/a.js", "var a = 9;\n")
    git(a, "add", "js/a.js")
    put(a, "js/a.js", "var a = 10;\n")
    stamp(a)
    git(a, "add", "index.html")
    c, out, js = hook("pre", bash(a, "git commit -m x"))
    ok(denied(js) and "js/a.js" in reason(js) and "git add js/a.js" in reason(js),
       "в индексе js/a.js не тот, что в рабочем каталоге: отказ, подсказка git add js/a.js (%s)" % reason(js)[:300])
    c, out, js = hook("pre", bash(a, "git commit -am x"))
    ok(not denied(js), "git commit -am: сверка с рабочими файлами, метки свежие — без отказа (%s)" % reason(js)[:200])
    c, out, js = hook("pre", bash(a, "git add js/a.js && git commit -m x"))
    ok(not denied(js), "git add js/a.js && git commit: файл возьмётся из рабочего каталога — без отказа (%s)" % reason(js)[:200])
    git(a, "add", "-A")
    git(a, "commit", "-qm", "x")

    # -a, -am, --amend, цепочка git add && git commit, git rebase --continue — с устаревшей меткой отказ
    put(a, "js/b.js", "var b = 11;\n")
    for cmd in ("git commit -a -m x", "git commit -am 'x'", "git commit --all -m x",
                "git add -A && git commit -m x", "git add js/b.js; git commit --amend --no-edit",
                "cd %s && git add . && git commit -qm x" % a):
        h = get(a, "index.html")
        c, out, js = hook("pre", bash(sub if cmd.startswith("cd") else a, cmd))
        ok(denied(js) and "git add index.html" in reason(js), "«%s» с устаревшей меткой: отказ" % cmd)
        put(a, "index.html", h)
    git(a, "add", "js/b.js")
    for cmd in ("git commit --amend --no-edit", "git rebase --continue", "GIT_EDITOR=true git rebase --continue",
                "git -C %s commit -m x" % a):
        h = get(a, "index.html")
        c, out, js = hook("pre", bash(a if "-C" not in cmd else base, cmd))
        ok(denied(js), "«%s» с устаревшей меткой в индексе: отказ" % cmd)
        put(a, "index.html", h)
    for cmd in ("git status", "echo 'git commit -m x'", "git log --grep commit", "git commit-tree HEAD^{tree}"):
        c, out, js = hook("pre", bash(a, cmd))
        ok(not denied(js) and not out.strip(), "«%s» — не коммит, хук молчит" % cmd)
    git(a, "add", "-A")
    git(a, "commit", "-qm", "b")

    # без набора — ничего
    whole = repo(base, "whole", "<!DOCTYPE html><html><body><script>var a=1;</script></body></html>\n")
    put(whole, "js/a.js", "var zz;\n")
    h = get(whole, "index.html")
    c, out, js = hook("post", edit(whole, os.path.join(whole, "js/a.js")))
    ok(get(whole, "index.html") == h and not out.strip(), "цельный index.html: после правки js/ хук ничего не делает")
    git(whole, "add", "-A")
    c, out, js = hook("pre", bash(whole, "git commit -m x"))
    ok(not denied(js) and not out.strip(), "цельный index.html: перед коммитом хук ничего не делает")

    # ошибка хука правке не мешает
    for data in ("не JSON", json.dumps([1, 2]), json.dumps({"tool_name": "Edit", "tool_input": None, "cwd": "/нет/такого"})):
        for mode in ("pre", "post"):
            c, out, js = hook(mode, data)
            ok(c == 0 and not denied(js), "сломанный ввод (%s, %s): код 0, без отказа" % (mode, data[:20]))
    put(a, "index.html", get(a, "index.html").replace("js/b.js", "js/net.js"))
    c, out, js = hook("post", edit(a, os.path.join(a, "js/a.js")))
    ok(c == 0, "тег на несуществующий файл: хук не падает (код %d)" % c)
    c, out, js = hook("pre", bash(a, "git commit -am x"))
    ok(c == 0, "перед коммитом тег на несуществующий файл: хук не падает (код %d, %s)" % (c, reason(js)[:200]))

# ── регистрация в .claude/settings.json рядом с хуком замка ──
with open(SETTINGS, encoding="utf-8") as f:
    st = json.load(f)
cmds = {ev: [(g.get("matcher"), h.get("command"), h.get("timeout")) for g in st["hooks"].get(ev, []) for h in g["hooks"]]
        for ev in ("PreToolUse", "PostToolUse")}
pre = [x for x in cmds["PreToolUse"] if "hooks/stamp.py" in (x[1] or "")]
post = [x for x in cmds["PostToolUse"] if "hooks/stamp.py" in (x[1] or "")]
ok(len(pre) == 1 and "Bash" in (pre[0][0] or "") and " pre " in pre[0][1] + " " and "|| true" in pre[0][1]
   and (pre[0][2] or 0) >= 15, "settings.json: PreToolUse Bash — stamp.py pre, «|| true», таймаут ≥ 15 (%s)" % pre)
ok(len(post) == 1 and all(t in (post[0][0] or "") for t in ("Edit", "Write", "MultiEdit", "Bash")) and " post" in post[0][1]
   and "|| true" in post[0][1] and (post[0][2] or 0) >= 15,
   "settings.json: PostToolUse Edit|Write|MultiEdit|Bash — stamp.py post, «|| true», таймаут ≥ 15 (%s)" % post)

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
