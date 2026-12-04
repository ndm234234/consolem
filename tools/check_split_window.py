#!/usr/bin/env python3
"""Проверка инструмента окна тишины (tools/split_window.py) во временных git-репозиториях.

Без браузера и без сети. Репозиторий-«origin» (bare) и клон с веткой split-files: index.html — синтетическая
цельная страница (опоры карты кода на месте), tools/split_map.json — синтетическая карта на 3 файла js/,
остальные tools/ скопированы из рабочего каталога. В origin/main после ответвления — правка index.html: её
переживает rebase. Проверки в браузере и Pages подменяются (функция запуска, функция загрузки).

Запуск из корня репозитория: python3 tools/check_split_window.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import contextlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
failed = 0


def ok(cond, what):
    global failed
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def git_env(base):
    env = dict(base)
    n = int(env.get("GIT_CONFIG_COUNT") or 0)
    env.update({"GIT_CONFIG_COUNT": str(n + 1), "GIT_CONFIG_KEY_%d" % n: "safe.directory", "GIT_CONFIG_VALUE_%d" % n: "*"})
    return env


def tmpdir():
    base = os.environ.get("CONSOLEM_TMP") or None
    if base:
        os.makedirs(base, exist_ok=True)
    return tempfile.TemporaryDirectory(prefix="check-split-window-", dir=base)


ENV = git_env(os.environ)
ENV.pop("GIT_DIR", None)
ENV.pop("GIT_WORK_TREE", None)
# самотесты окна — одна быстрая команда, браузер — пусто; Pages — адрес, который не отвечает
ENV["SPLIT_WINDOW_SELFTESTS"] = json.dumps([["tools/stamp.py", "--check"]])
ENV["SPLIT_WINDOW_PAGES"] = "http://127.0.0.1:9/consolem/"


def sh(cwd, *args, check=True):
    r = subprocess.run(list(args), cwd=cwd, capture_output=True, text=True, env=ENV, timeout=600)
    if check and r.returncode:
        raise RuntimeError("%s: %s" % (" ".join(args), r.stdout + r.stderr))
    return r


def git(cwd, *args, check=True):
    return sh(cwd, "git", *args, check=check)


def out(cwd, *args):
    return git(cwd, *args).stdout.strip()


def tool(cwd, *args, env=None):
    old = dict(ENV)
    ENV.update(env or {})
    try:
        r = sh(cwd, sys.executable, os.path.join(cwd, "tools", "split_window.py"), *args, check=False)
    finally:
        ENV.clear()
        ENV.update(old)
    return r.returncode, r.stdout + r.stderr


# ── участок labelPass из патча окна: до правки, после, и такой, на который патч не ложится ──
def patch_sides():
    before, after = [], []
    with open(os.path.join(TOOLS, "split_window_labelpass.patch"), encoding="utf-8") as f:
        body = f.read().split("\n@@", 1)[1].split("\n", 1)[1]
    for l in body.splitlines():
        if l.startswith((" ", "-")):
            before.append(l[1:])
        if l.startswith((" ", "+")):
            after.append(l[1:])
    return before, after


TIPS_BEFORE, TIPS_AFTER = patch_sides()
TIPS = {"before": TIPS_BEFORE, "after": TIPS_AFTER,
        "broken": [l.replace("let labelQueued=false;", "let labelQueued=0;") for l in TIPS_BEFORE]}


# ── синтетическая страница: опоры карты на месте, 110 разделов ──
def page(edit=None, tips="before"):
    big = []
    for s in range(110):
        big.append("// ── Раздел %03d ──" % s)
        big += ["var v%03d_%d = %d;" % (s, i, i) for i in range(10)]
        if s == 0:
            tabs = ["t%d" % i for i in range(12)] + ["h0", "h1"]
            big += ["function paint(){", "  const ui={a:secA,b:secB};", "  return ui;", "}",
                    "function secA(){ return 1; }", "function secB(){ return 2; }",
                    "function gear(){}", "function tabGo(){}", "function setApp(){}", "function formBase(){}",
                    "function find(){}", "function onEv(){}",
                    "function tabsFor(n){",
                    "  return [" + ",".join('["t%d","Вкладка %d"]' % (i, i) for i in range(12)) + "];",
                    "}",
                    "function tabsForHand(n){",
                    '  if(n.type==="cam")return[["h0","Камера"],["h1","Запись"]];',
                    "  return [];",
                    "}",
                    "function tabBody(tab){"] + ['  if(tab==="%s")return secA();' % k for k in tabs] + ["}"]
            big += ["function tipsInit(){"] + TIPS[tips] + ["}"]
    text = "\n".join(["<!DOCTYPE html>", "<html>", "<head>", "<style>", "body{margin:0}", "</style>", "</head>",
                      "<body>", "<div>разметка</div>", "<script>"] + big + ["</script>", "</body>", "</html>", ""])
    return text.replace("var v005_3 = 3;", edit) if edit else text


MAP = {"css": "css/app.css", "js": [{"file": "js/boot.js", "from": None}, {"file": "js/b.js", "from": "Раздел 040"},
                                    {"file": "js/start.js", "from": "Раздел 080"}], "move": []}


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def make_repo(tmp, branch_edit=None, tips="before", other_edit="var v005_3 = 33;"):
    """origin.git, клон work на ветке split-files (коммит tools/ поверх main) и правка index.html в origin/main
    после ответвления. branch_edit(work) — ещё правка ветки (коммитом). Возвращает путь клона."""
    origin, work, other = (os.path.join(tmp, n) for n in ("origin.git", "work", "other"))
    ENV["CONSOLEM_TMP"] = tmp            # журнал прогона и временные worktree — внутри tmp, уберутся с ним
    git(tmp, "init", "-q", "--bare", "-b", "main", origin)
    git(tmp, "init", "-q", "-b", "main", work)
    for k, v in (("user.name", "Проверка"), ("user.email", "check@example.invalid"), ("commit.gpgsign", "false")):
        git(work, "config", k, v)
    os.makedirs(os.path.join(work, "tools"))
    for f in os.listdir(TOOLS):
        if f.endswith((".py", ".json", ".patch")):
            shutil.copy(os.path.join(TOOLS, f), os.path.join(work, "tools", f))
    write(os.path.join(work, "tools", "split_map.json"), json.dumps(MAP, ensure_ascii=False, indent=1) + "\n")
    write(os.path.join(work, "index.html"), page(tips=tips))
    write(os.path.join(work, ".gitignore"), "__pycache__/\n")
    write(os.path.join(work, "CHANGES.md"), "# Что изменилось в `index.html`\n\n## Прошлая правка\n\nТекст.\n")
    git(work, "add", "-A")
    git(work, "commit", "-q", "-m", "начало")
    git(work, "remote", "add", "origin", origin)
    git(work, "push", "-q", "-u", "origin", "main")
    git(work, "checkout", "-q", "-b", "split-files")
    write(os.path.join(work, "tools", "note.txt"), "инструменты ветки\n")
    git(work, "add", "tools/note.txt")
    git(work, "commit", "-q", "-m", "ветка: инструменты")
    if branch_edit:
        branch_edit(work)
        git(work, "add", "-A")
        git(work, "commit", "-q", "-m", "ветка: правка")
    git(tmp, "clone", "-q", origin, other)
    for k, v in (("user.name", "Другой"), ("user.email", "other@example.invalid"), ("commit.gpgsign", "false")):
        git(other, "config", k, v)
    write(os.path.join(other, "index.html"), page(other_edit, tips=tips))
    git(other, "commit", "-q", "-am", "Макет: правка до окна")
    git(other, "push", "-q", "origin", "main")
    # неотслеживаемые файлы, которые окно не трогает
    write(os.path.join(work, ".superpowers", "x.md"), "заметка\n")
    write(os.path.join(work, "index.html.fn"), "fn\n")
    return work


def status(work):
    return [l for l in git(work, "status", "--porcelain").stdout.splitlines()]


def worktrees(work):
    return [l for l in out(work, "worktree", "list", "--porcelain").splitlines() if l.startswith("worktree ")]


MSG = ("Макет: разрез index.html на набор файлов — index.html, css/app.css и 3 файла js/ по tools/split_map.json; "
       "код не менялся: split.py --join даёт прежний index.html байт в байт")
LABEL = ("Макет: подпись кнопки-значка снимается, когда у кнопки появились слова — иначе после разреза на набор "
         "файлов кнопка ассистента в шапке читается «Ассистент (Ctrl+I)» вместо статуса")
ALLOWED = {"?? .superpowers/", "?? index.html.fn"}

sys.path.insert(0, TOOLS)
try:
    import split_window  # noqa: E402
except ImportError as e:
    print("FAIL tools/split_window.py не импортируется: %s" % e)
    sys.exit(1)

# ── check ──
with tmpdir() as tmp:
    work = make_repo(tmp)
    rc, msg = tool(work, "check")
    ok(rc == 0, "check на чистой ветке: код 0 (%s)" % msg.strip()[-300:])
    ok("index.html" in msg and "1 коммит" in msg, "check: назван коммит origin/main после ветки, который тронул index.html")
    ok("не готово" not in msg, "check: нет пунктов «не готово»")
    ok("файлов: 5" in msg, "check: разрез origin/main — 5 файлов набора")
    ok("Сообщение команде" in msg and "push" in msg, "check: текст сообщения команде")
    ok("внимание" not in msg, "check: .superpowers/ и index.html.fn не предупреждение")
    ok("подписи кнопки-значка" in msg and "run внесёт" in msg, "check: правки labelPass нет — run внесёт отдельным коммитом")
    ok(len(worktrees(work)) == 1, "check: временный worktree удалён")
    ok(out(work, "rev-parse", "--abbrev-ref", "HEAD") == "split-files" and set(status(work)) <= ALLOWED,
       "check: ветка и рабочий каталог не изменились")
    write(os.path.join(work, "tools", "note.txt"), "правка без коммита\n")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "не готово" in msg and "tools/note.txt" in msg, "check в грязном каталоге: код 1, назван файл")
    git(work, "checkout", "--", "tools/note.txt")
    write(os.path.join(work, "lishnij.txt"), "x\n")
    rc, msg = tool(work, "check")
    ok(rc == 0 and "внимание" in msg and "lishnij.txt" in msg, "check: чужой неотслеживаемый файл — предупреждение, не отказ")
    os.remove(os.path.join(work, "lishnij.txt"))
    git(work, "checkout", "-q", "main")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "split-files" in msg, "check не на ветке split-files: код 1")

# ── run --no-browser: разрез, метки, коммит ──
with tmpdir() as tmp:
    work = make_repo(tmp)
    head0 = out(work, "rev-parse", "HEAD")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 0, "run --no-browser: код 0 (%s)" % msg.strip()[-400:])
    ok(out(work, "log", "-1", "--format=%s") == MSG, "run: сообщение коммита разреза")
    ok("Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" in out(work, "log", "-1", "--format=%b"),
       "run: строка Co-Authored-By")
    base = out(work, "rev-parse", "HEAD~1")
    base0 = out(work, "rev-parse", "HEAD~2")
    ok(git(work, "merge-base", "--is-ancestor", "origin/main", base0, check=False).returncode == 0 and base0 != head0,
       "run: ветка перенесена на origin/main (rebase), BASE0 — до правки labelPass")
    ok(out(work, "log", "-1", "--format=%s", base) == LABEL, "run: правка labelPass — отдельный коммит перед разрезом")
    ok(out(work, "show", "--name-only", "--format=", base) == "index.html"
       and git(work, "show", "%s:index.html" % base).stdout == page("var v005_3 = 33;", tips="after"),
       "run: коммит правки меняет только index.html — ровно патч")
    ok("Co-Authored-By: Claude Opus 5.5" in out(work, "log", "-1", "--format=%b", base), "run: Co-Authored-By у правки")
    names = sorted(out(work, "show", "--name-only", "--format=", "HEAD").splitlines())
    ok(names == ["CHANGES.md", "css/app.css", "index.html", "js/b.js", "js/boot.js", "js/start.js"],
       "run: в коммите только index.html, css/, js/, CHANGES.md (%s)" % names)
    idx = out(work, "show", "HEAD:index.html")
    ok('<script src="js/boot.js?v=' in idx and "var v000_0" not in idx, "run: index.html в коммите разрезан и с метками")
    ok(sh(work, sys.executable, "tools/stamp.py", "--check", check=False).returncode == 0, "run: метки свежие (stamp.py --check)")
    j = os.path.join(tmp, "joined.html")
    sh(work, sys.executable, "tools/split.py", "--join", work, "--out", j)
    with open(j, encoding="utf-8", newline="") as f:
        ok(f.read() == git(work, "show", "HEAD~1:index.html").stdout, "run: split.py --join даёт index.html коммита правки")
    ch = out(work, "show", "HEAD:CHANGES.md")
    ok("## Разрез index.html на набор файлов" in ch and "labelPass" in ch, "run: раздел в CHANGES.md, правка labelPass упомянута")
    ok("git push origin HEAD:main" in msg and "split_window.py verify" in msg, "run: команды владельцу — push и verify")
    ok("git reset --hard %s" % base0 in msg, "run: откат до push с настоящим SHA BASE0 (до правки)")
    ok("origin/main не ушёл" in msg, "run: перед «Готово» origin/main проверен заново")
    ok(set(status(work)) <= ALLOWED and os.path.isfile(os.path.join(work, ".superpowers", "x.md"))
       and os.path.isfile(os.path.join(work, "index.html.fn")), "run: каталог чист, .superpowers/ и index.html.fn на месте")
    lk = sh(work, sys.executable, "tools/index_lock.py", "status").stdout
    ok("разрез index.html" in lk, "run: замок ядра взят и не снят")
    ok(len(worktrees(work)) == 1, "run: лишних worktree нет")
    # повторный run на ветке с разрезом — отказ с советом, ветка не тронута
    head1 = out(work, "rev-parse", "HEAD")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "разрез уже в ветке" in msg and "git reset --hard %s" % base0 in msg and "git log --oneline -3" in msg
       and "git push origin HEAD:main" in msg, "повторный run: отказ «разрез уже в ветке», откат к BASE0 и push")
    ok(out(work, "rev-parse", "HEAD") == head1 and set(status(work)) <= ALLOWED and "патч labelPass" not in msg,
       "повторный run: ветка не тронута, ложного отказа labelPass нет")
    # подсказка замка по факту: прерывание внутри take — Window.state() видит свой замок
    import io
    win = split_window.Window(work, False, False)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        win.state()
    ok("index_lock.py release" in buf.getvalue(), "state(): свой замок по факту — подсказка release")
    # verify до push — отказ, Pages не дёргается
    rc, msg = tool(work, "verify")
    ok(rc == 1 and "push ещё не прошёл" in msg, "verify до push: отказ «push ещё не прошёл»")
    # push — затем verify с подменой загрузки
    git(work, "push", "-q", "origin", "HEAD:main")
    stamped = idx

    def fake(url, timeout=0):
        calls.append(url)
        if "/index.html" in url:
            return 200, pages_text[0]
        return (200, "код") if "js/start.js?v=" in url else (404, "")

    calls, pages_text = [], [git(work, "show", "HEAD~1:index.html").stdout]
    rc = split_window.verify(work, fetch=fake, base_url="https://example.invalid/c/", wait=0, interval=0,
                             sleep=lambda s: None)
    ok(rc == 1 and len(calls) == 1, "verify: Pages ещё со старой цельной страницей — отказ после ожидания")
    calls, pages_text = [], [stamped]
    rc = split_window.verify(work, fetch=fake, base_url="https://example.invalid/c/", wait=0, interval=0,
                             sleep=lambda s: None)
    ok(rc == 0, "verify: Pages с новыми метками и js/start.js 200 — код 0")
    ok(any("js/start.js?v=" in c for c in calls), "verify: запрошен js/start.js?v=…")
    ok("/index.html?t=" in calls[0], "verify: index.html с ?t= против кэша")
    lk = sh(work, sys.executable, "tools/index_lock.py", "status").stdout
    ok("Замок: нет" in lk, "verify: замок снят")
    rc, msg = tool(work, "verify", "--help")
    ok(rc == 0 and "git revert" in msg, "verify --help: откат после push через git revert")

# ── сбой самопроверки: сломанная карта и сбой проверки после записи файлов ──
def broken_map(w):
    mp = json.loads(json.dumps(MAP))
    mp["js"][1]["from"] = "Раздел 999"
    write(os.path.join(w, "tools", "split_map.json"), json.dumps(mp, ensure_ascii=False) + "\n")


def broken_check(w):
    write(os.path.join(w, "tools", "check_set.py"), "import sys\nprint('отказ для проверки')\nsys.exit(1)\n")


for what, edit, word in (("сломанная карта", broken_map, "split.py"), ("сбой check_set после записи", broken_check, "check_set.py")):
    with tmpdir() as tmp:
        work = make_repo(tmp, edit)
        rc, msg = tool(work, "run", "--no-browser")
        ok(rc == 1 and word in msg and "Что случилось" in msg and "Что делать" in msg,
           "%s: отказ, назван %s, «что случилось / что делать»" % (what, word))
        ok(out(work, "log", "-1", "--format=%s") == LABEL, "%s: коммита разреза нет, правка labelPass осталась" % what)
        ok("git reset --hard " in msg and "Состояние" in msg, "%s: напечатаны состояние и откат" % what)
        ok(set(status(work)) <= ALLOWED and not os.path.exists(os.path.join(work, "js"))
           and not os.path.exists(os.path.join(work, "css")), "%s: рабочий каталог чист, js/ и css/ нет" % what)
        with open(os.path.join(work, "index.html"), encoding="utf-8", newline="") as f:
            ok(f.read() == git(work, "show", "HEAD:index.html").stdout, "%s: index.html снова цельный" % what)

# ── run --dry-run: ветка не меняется; замок другой сессии — показать, не брать ──
with tmpdir() as tmp:
    work = make_repo(tmp)
    head0 = out(work, "rev-parse", "HEAD")
    other = os.path.join(tmp, "wt-other")
    git(work, "worktree", "add", "-q", "-b", "drugaya", other)
    r = sh(other, sys.executable, "tools/index_lock.py", "take", "чужая правка")
    ok(r.returncode == 0, "другая сессия взяла замок")
    rc, msg = tool(work, "run", "--dry-run", "--no-browser")
    ok(rc == 0, "run --dry-run --no-browser: код 0 (%s)" % msg.strip()[-400:])
    ok("репетиция" in msg.lower() and "wt-other" in msg, "dry-run: назван владелец чужого замка, это репетиция")
    ok(out(work, "rev-parse", "HEAD") == head0 and set(status(work)) <= ALLOWED, "dry-run: ветка и каталог не изменились")
    ok(len(worktrees(work)) == 2, "dry-run: временный worktree удалён (остался только wt-other)")
    lk = sh(work, sys.executable, "tools/index_lock.py", "status").stdout
    ok("чужая правка" in lk and "разрез" not in lk, "dry-run: замок не взят, чужой на месте")
    ok("Журнал" in msg, "dry-run: назван каталог журнала")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "wt-other" in msg and "release --force" in msg, "run при чужом замке: отказ с именем и подсказкой")
    ok(out(work, "rev-parse", "HEAD") == head0, "run при чужом замке: ветка не тронута")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "wt-other" in msg and "Traceback" not in msg, "check при чужом замке: код 1, назван владелец")


# ── правка labelPass: уже есть в origin/main — шаг пропущен; не ложится — отказ ──
with tmpdir() as tmp:
    work = make_repo(tmp, tips="after")
    rc, msg = tool(work, "check")
    ok(rc == 0 and "есть в origin/main" in msg, "check: правка labelPass уже есть в origin/main")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 0 and out(work, "log", "-1", "--format=%s", "HEAD~1") != LABEL and "пропущен" in msg,
       "run: правка уже есть — шаг пропущен, коммита правки нет")
with tmpdir() as tmp:
    work = make_repo(tmp, tips="broken")
    head0 = out(work, "rev-parse", "HEAD")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "внести руками" in msg, "check: патч labelPass не ложится — «не готово», внести руками")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "labelPass" in msg and "Что делать" in msg, "run: патч не ложится — отказ")
    ok(out(work, "log", "-1", "--format=%s") not in (LABEL, MSG) and set(status(work)) <= ALLOWED,
       "run: патч не ложится — коммитов окна нет, каталог чист")
    ok("index_lock.py release" in msg, "run: отказ после взятия замка — подсказка снять замок")

# ── конфликт rebase: check — «не готово», run — отказ, ветка как была ──
with tmpdir() as tmp:
    work = make_repo(tmp, lambda w: write(os.path.join(w, "index.html"), page("var v005_3 = 7;")))
    head0 = out(work, "rev-parse", "HEAD")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "3. rebase" in msg and "конфликт" in msg, "check при конфликте rebase: код 1, пункт 3")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "конфликт" in msg and "index_lock.py release" in msg, "run при конфликте rebase: отказ, подсказка про замок")
    gd = out(work, "rev-parse", "--git-dir")
    ok(out(work, "rev-parse", "HEAD") == head0 and set(status(work)) <= ALLOWED
       and not any(os.path.exists(os.path.join(work, gd, d)) for d in ("rebase-merge", "rebase-apply")),
       "run при конфликте rebase: ветка как была, rebase не висит")

# ── сбой самотеста шага 7: коммит разреза есть, откат напечатан ──
def failing(w):
    write(os.path.join(w, "tools", "fail_test.py"), "import sys\nprint('FAIL нарочно')\nsys.exit(1)\n")
    write(os.path.join(w, "tools", "interrupt.py"),
          "import os, signal, time\nos.kill(os.getppid(), signal.SIGINT)\ntime.sleep(5)\n")


with tmpdir() as tmp:
    work = make_repo(tmp, failing)
    rc, msg = tool(work, "run", "--no-browser", env={"SPLIT_WINDOW_SELFTESTS": json.dumps([["tools/fail_test.py"]])})
    base0 = out(work, "rev-parse", "HEAD~2")
    ok(rc == 1 and out(work, "log", "-1", "--format=%s") == MSG, "сбой самотеста: отказ, коммит разреза остался")
    ok("git reset --hard %s" % base0 in msg and "fail_test" in msg, "сбой самотеста: откат с SHA BASE0, назван самотест")
    git(work, "reset", "-q", "--hard", base0)
    split_window.index_lock.release(work)
    # прерывание (Ctrl+C) в шаге 7: «ПРЕРВАНО», состояние, откат
    rc, msg = tool(work, "run", "--no-browser", env={"SPLIT_WINDOW_SELFTESTS": json.dumps([["tools/interrupt.py"]])})
    b0 = out(work, "rev-parse", "HEAD~2")
    ok(rc != 0 and "ПРЕРВАНО" in msg and "Traceback" not in msg, "Ctrl+C: «ПРЕРВАНО», без трассировки (%s)" % msg.strip()[-300:])
    ok("git reset --hard %s" % b0 in msg and "Шаги:" in msg and "7." in msg.split("ПРЕРВАНО")[1],
       "Ctrl+C: таблица шагов, текущий шаг и откат с SHA")

# ── rebase висит в каталоге — run отказывает с «git rebase --abort» ──
with tmpdir() as tmp:
    work = make_repo(tmp, lambda w: write(os.path.join(w, "index.html"), page("var v005_3 = 7;")))
    git(work, "fetch", "-q", "origin")
    git(work, "rebase", "origin/main", check=False)
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "git rebase --abort" in msg, "run в каталоге с незаконченным rebase: отказ с «git rebase --abort»")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "git rebase --abort" in msg, "check в каталоге с незаконченным rebase: «не готово»")
    git(work, "rebase", "--abort")

# ── замок не читается: check — «не готово», run — отказ ──
with tmpdir() as tmp:
    work = make_repo(tmp)
    lp = split_window.index_lock.lock_path(work)
    write(lp, "{не json")
    rc, msg = tool(work, "check")
    ok(rc == 1 and "замок не прочитан" in msg, "check: нечитаемый замок — «не готово»")
    rc, msg = tool(work, "run", "--no-browser")
    ok(rc == 1 and "замок не прочитан" in msg and out(work, "log", "-1", "--format=%s") != MSG, "run: нечитаемый замок — отказ")
    os.remove(lp)

# ── push отклонён: origin/main ушёл вперёд — push-retry ──
with tmpdir() as tmp:
    work = make_repo(tmp, failing)
    rc, msg = tool(work, "run", "--no-browser")
    other = os.path.join(tmp, "other")
    git(other, "pull", "-q", "--rebase", "origin", "main")
    write(os.path.join(other, "index_07_x.html"), "прототип\n")
    git(other, "add", "-A")
    git(other, "commit", "-q", "-m", "Прототип 07: правка в окне")
    git(other, "push", "-q", "origin", "main")
    bad = {"SPLIT_WINDOW_SELFTESTS": json.dumps([["tools/fail_test.py"]])}
    rc, msg = tool(work, "push-retry", env=bad)
    ok(rc == 1 and "fail_test" in msg and git(work, "merge-base", "--is-ancestor", "origin/main", "HEAD",
                                               check=False).returncode == 0,
       "push-retry: rebase прошёл, самотест упал — отказ")
    rc, msg = tool(work, "push-retry", env=bad)
    ok(rc == 1 and "fail_test" in msg and "rebase не нужен" in msg,
       "повторный push-retry после упавшей проверки: проверки снова, отказ (не «Push» без проверок)")
    rc, msg = tool(work, "push-retry")
    ok(rc == 0 and git(work, "merge-base", "--is-ancestor", "origin/main", "HEAD", check=False).returncode == 0
       and out(work, "log", "-1", "--format=%s") == MSG, "push-retry: ветка снова на origin/main, коммит разреза сверху")
    ok("git push origin HEAD:main" in msg and "git log --oneline -3" in msg, "push-retry: команда push и как найти откат")
    write(os.path.join(other, "index.html"), page("var v005_4 = 44;"))
    git(other, "commit", "-q", "-am", "Макет: правка в окне")
    git(other, "push", "-q", "origin", "main")
    head1 = out(work, "rev-parse", "HEAD")
    rc, msg = tool(work, "push-retry")
    ok(rc == 1 and "окно нарушено" in msg and out(work, "rev-parse", "HEAD") == head1,
       "push-retry: новый коммит тронул index.html — «окно нарушено», ветка не тронута")

# ── проверки в браузере: по одной, эталон на BASE только при сбое (подмена запуска) ──
with tmpdir() as tmp:
    checks = [["tools/check_ui.py"], ["tools/check_perf.py", "--quick"], ["tools/check_webui.py"]]

    def runner_for(bad_split, bad_base):
        log = []

        def run(argv, cwd, logpath):
            log.append((argv[-1] if argv[-1].startswith("--") else argv[0], cwd))
            name = os.path.basename(argv[0])
            bad = name in (bad_base if cwd == "BASE" else bad_split)
            write(logpath, "сценарии…\nFAIL что-то\nRESULT %s\n" % ("fail" if bad else "pass") if bad else "RESULT pass\n")
            return 1 if bad else 0
        return run, log

    @contextlib.contextmanager
    def base_copy(sha):
        yield "BASE"

    run, log = runner_for(set(), set())
    res = split_window.browser_checks("SPLIT", "abc", tmp, run, checks, base_copy)
    ok(res.ok and [c for _, c in log] == ["SPLIT"] * 3, "браузер: всё прошло — три проверки по одной, эталон не нужен")
    run, log = runner_for({"check_perf.py"}, set())
    res = split_window.browser_checks("SPLIT", "abc", tmp, run, checks, base_copy)
    ok(not res.ok and ("--quick", "BASE") in log and "сломал разрез" in res.text,
       "браузер: упало только на разрезе — «сломал разрез», отказ")
    ok(os.path.isfile(os.path.join(tmp, "check_perf--quick.log")), "браузер: полный вывод — в журнале")
    run, log = runner_for({"check_ui.py"}, {"check_ui.py"})
    res = split_window.browser_checks("SPLIT", "abc", tmp, run, checks, base_copy)
    ok(res.ok and "было и до разреза" in res.text and [c for _, c in log].count("BASE") == 1,
       "браузер: упало и на BASE теми же FAIL — «было и до разреза», не мешает")

    def run_diff(argv, cwd, logpath):
        write(logpath, "FAIL %s\nRESULT fail\n" % ("сценарий А" if cwd == "BASE" else "сценарий Б"))
        return 1

    res = split_window.browser_checks("SPLIT", "abc", tmp, run_diff, checks[:1], base_copy)
    ok(not res.ok and "неясно" in res.text and "check_ui-base.log" in res.text,
       "браузер: упало на обоих, но разные FAIL — «неясно», отказ с журналами")
    ok(split_window.TIMEOUTS == {"check_ui.py": 2400, "check_perf.py": 600, "check_webui.py": 2100},
       "таймауты: check_ui 40 мин, check_perf 10 мин, check_webui 35 мин (идёт ~15 мин по репетиции)")
    slow = os.path.join(tmp, "slow.py")
    mark = os.path.join(tmp, "term.txt")
    write(slow, "import signal, sys, time\n"
                "def bye(*a):\n    open(%r, 'w').write('TERM')\n    sys.exit(0)\n"
                "signal.signal(signal.SIGTERM, bye)\nprint('жду')\ntime.sleep(30)\n" % mark)
    t = time.time()
    try:
        split_window.run_logged([slow], tmp, os.path.join(tmp, "slow.log"), timeout=1)
        ok(False, "таймаут проверки: Refuse")
    except split_window.Refuse as e:
        ok("не закончилась" in e.what and "slow.log" in e.todo and time.time() - t < 15,
           "таймаут проверки: Refuse с журналом, процесс убит")
        ok(os.path.isfile(mark), "таймаут: сначала SIGTERM — обработчик проверки успел закрыть своё (Chrome)")

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
