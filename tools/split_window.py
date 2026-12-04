#!/usr/bin/env python3
"""Окно тишины: разрез index.html на набор файлов в ветке split-files (docs/split-window.md).

  python3 tools/split_window.py check                         до окна, только чтение: готово / не готово
  python3 tools/split_window.py run [--no-browser] [--dry-run]  в окне: rebase, разрез, метки, коммит, проверки
  python3 tools/split_window.py verify                        после push: origin/main, Pages, снять замок

Запуск — из рабочего каталога ветки split-files. Инструмент ничего не пушит: push делает владелец.
--no-browser — без проверок в браузере (шаги 8–9): репетиция и самотест.
--dry-run    — всё то же во временном git worktree от HEAD ветки: ветка не меняется, замок не берётся,
               worktree в конце удаляется, журнал остаётся.
Журнал прогона — CONSOLEM_TMP (иначе системный tmp)/split-window-<время>/.

Для самотеста (tools/check_split_window.py): SPLIT_WINDOW_SELFTESTS и SPLIT_WINDOW_BROWSER — списки команд
в JSON ([["tools/x.py", "--ключ"], …]) вместо шагов 7 и 8; SPLIT_WINDOW_PAGES — адрес сайта вместо Pages.
"""
import argparse
import contextlib
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
sys.path.insert(0, TOOLS)

BRANCH = "split-files"
PAGES = "https://ndm234234.github.io/consolem/"
COAUTHOR = "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
MSG_HEAD = "Макет: разрез index.html на набор файлов"
LOCK_WHAT = "разрез index.html"
# неотслеживаемые файлы, которые окно не трогает и не коммитит
KEEP_UNTRACKED = ("index.html.fn", ".superpowers/")
SELFTESTS = [["tools/check_page_set.py"], ["tools/check_check_set.py"], ["tools/check_check_cards.py"],
             ["tools/check_split.py"], ["tools/check_proto.py"], ["tools/check_build_webui.py"],
             ["tools/check_page_tools.py"], ["tools/check_stamp_hook.py"], ["tools/index_lock.py", "--selftest"],
             ["tools/check_outline.py"], ["tools/check_api.py"]]
BROWSER = [["tools/check_ui.py"], ["tools/check_perf.py", "--quick"], ["tools/check_webui.py"]]
PAGES_WAIT = 600        # с: сколько ждать Pages после push
PAGES_EVERY = 30        # с: как часто спрашивать
STAMP_TAG_RE = re.compile(r"""(?:src|href)\s*=\s*["']((?:js|css|cards)/[^"'?#>\s]+)\?v=([0-9a-fA-F]+)["']""")

ESTIMATE = ("rebase и разрез — 1–2 мин; самотесты без браузера — 1–2 мин; проверки в браузере по одной "
            "(check_ui, check_perf --quick, check_webui) — 12–25 мин; если проверка упала — та же проверка на "
            "цельной странице, ещё до 12 мин; push и Pages — 5–10 мин. Итого 25–45 мин, с запасом — 1 ч.")
TEAM_BEFORE = """Сообщение команде перед окном:
  Окно тишины для index.html: <дата, время начала>, около 1 ч.
  До начала: отправьте push всех правок index.html. Правка, которую вы не отправили, потом сама не наложится.
  С начала окна до сигнала: не правьте index.html. Прототипы index_NN*.html правьте дальше."""
TEAM_AFTER = """Сообщение команде после окна:
  Окно тишины закрыто, index.html разрезан. Сделайте:
  1. git fetch origin && git rebase origin/main (в основной копии — git pull --rebase).
  2. Основной макет теперь — index.html + js/ + css/. Где класть код и прототипы — CLAUDE.md.
  3. Правка index.html, которую вы не отправили до окна, сама не наложится. Перенесите её через склейку:
     python3 tools/split.py --join (скилл proto-promote, раздел о цельных прототипах).
  4. Перезапустите сессии Claude Code, начатые до окна: у них старые хуки и CLAUDE.md."""


def git_env(base):
    """Окружение git с safe.directory=* (hgfs): ключ добавляется к GIT_CONFIG_* из base, а не затирает их."""
    env = dict(base)
    n = int(env.get("GIT_CONFIG_COUNT") or 0)
    if any(env.get("GIT_CONFIG_KEY_%d" % i) == "safe.directory" and env.get("GIT_CONFIG_VALUE_%d" % i) == "*"
           for i in range(n)):
        return env
    env.update({"GIT_CONFIG_COUNT": str(n + 1), "GIT_CONFIG_KEY_%d" % n: "safe.directory", "GIT_CONFIG_VALUE_%d" % n: "*"})
    return env


os.environ.update(git_env(os.environ))   # и для index_lock.py, который зовёт git сам
import index_lock  # noqa: E402


class Refuse(Exception):
    """Отказ: что случилось, что делать."""

    def __init__(self, what, todo):
        super().__init__(what)
        self.what, self.todo = what, todo


def git(cwd, *args, check=False, timeout=300):
    r = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, env=os.environ, timeout=timeout)
    if check and r.returncode:
        raise Refuse("git %s: %s" % (" ".join(args), (r.stderr or r.stdout).strip()),
                     "проверь каталог %s и повтори" % cwd)
    return r


def out(cwd, *args):
    return git(cwd, *args, check=True).stdout.strip()


def py(cwd, *args, timeout=3600):
    r = subprocess.run([sys.executable, *args], cwd=cwd, capture_output=True, text=True, env=os.environ, timeout=timeout)
    return r.returncode, (r.stdout + r.stderr).rstrip()


def tmp_base():
    base = os.environ.get("CONSOLEM_TMP") or tempfile.gettempdir()
    os.makedirs(base, exist_ok=True)
    return base


def now():
    return datetime.datetime.now().strftime("%H:%M:%S")


def files_word(n):
    if n % 10 == 1 and n % 100 != 11:
        return "%d файл" % n
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return "%d файла" % n
    return "%d файлов" % n


def commits_word(n):
    return files_word(n).replace("файл", "коммит")


def commit_message(njs):
    return ("%s — index.html, css/app.css и %s js/ по tools/split_map.json; код не менялся: split.py --join даёт "
            "прежний index.html байт в байт\n\n%s\n" % (MSG_HEAD, files_word(njs), COAUTHOR))


@contextlib.contextmanager
def worktree(root, ref, prefix):
    """Временный git worktree --detach на ref; в конце удаляется."""
    d = tempfile.mkdtemp(prefix=prefix, dir=tmp_base())
    r = git(root, "worktree", "add", "--detach", d, ref)
    if r.returncode:
        shutil.rmtree(d, ignore_errors=True)
        raise Refuse("временный worktree не создан: %s" % r.stderr.strip(), "проверь git worktree list и место на диске")
    try:
        yield d
    finally:
        git(root, "worktree", "remove", "--force", d)
        git(root, "worktree", "prune")
        shutil.rmtree(d, ignore_errors=True)


# ── Проверки до окна ─────────────────────────────────────────────────────
def tree_state(root):
    """(беды, предупреждения, неотслеживаемые) рабочего каталога для п. 1."""
    bad, warn = [], []
    br = git(root, "branch", "--show-current").stdout.strip()
    if br != BRANCH:
        bad.append("текущая ветка «%s», нужна %s" % (br or "без ветки", BRANCH))
    untracked = []
    for line in git(root, "status", "--porcelain").stdout.splitlines():
        path = line[3:]
        if line.startswith("??"):
            if path in KEEP_UNTRACKED or any(path.startswith(k) for k in KEEP_UNTRACKED if k.endswith("/")):
                continue
            untracked.append(path)
        else:
            bad.append("изменён и не закоммичен: %s" % path)
    if untracked:
        warn.append("неотслеживаемые файлы (окно их не коммитит): %s" % ", ".join(untracked))
    return bad, warn, untracked


def lock_info(root):
    """(занят ли другим, строки status, правки без push в других каталогах)."""
    try:
        lk, free, why = index_lock.lock_state(root)
        lines = index_lock.status(root)
        other = index_lock.pending_elsewhere(root)
    except Exception as e:  # noqa: BLE001 — замок не должен ронять проверку трассировкой
        return False, ["замок не прочитан: %s" % e], []
    return (lk is not None and not free), lines, other


def origin_state(root):
    """git fetch origin и что пришло в origin/main после ветки."""
    r = git(root, "fetch", "origin", timeout=600)
    if r.returncode:
        raise Refuse("git fetch origin: %s" % r.stderr.strip(), "проверь сеть и доступ к origin, повтори")
    mb = out(root, "merge-base", "HEAD", "origin/main")
    n = int(out(root, "rev-list", "--count", "%s..origin/main" % mb))
    touched = int(out(root, "rev-list", "--count", "%s..origin/main" % mb, "--", "index.html"))
    mine = int(out(root, "rev-list", "--count", "origin/main..HEAD"))
    own_index = bool(out(root, "diff", "--name-only", mb, "HEAD", "--", "index.html", "js", "css"))
    return n, touched, mine, own_index


def try_split(root):
    """п. 3–4: rebase во временной копии и разрез index.html origin/main. (rebase прошёл?, строки, беды)."""
    lines, bad = [], []
    with worktree(root, "HEAD", "split-window-check-") as d:
        r = git(d, "rebase", "origin/main")
        rebased = r.returncode == 0
        if not rebased:
            git(d, "rebase", "--abort")
            bad.append("rebase ветки на origin/main — конфликт: %s" % ((r.stdout + r.stderr).strip().splitlines() or ["?"])[-1])
        else:
            lines.append("rebase ветки на origin/main во временной копии — без конфликтов")
        page = os.path.join(d, "origin-main-index.html")
        with open(page, "w", encoding="utf-8", newline="") as f:
            f.write(out_raw(root, "show", "origin/main:index.html"))
        if '<script src="js/' in open(page, encoding="utf-8").read():
            bad.append("index.html на origin/main уже разрезан")
            return rebased, lines, bad
        setd = os.path.join(d, "set-out")
        t = time.time()
        rc, msg = py(d, "tools/split.py", page, "--out", setd)
        if rc:
            bad.append("index.html origin/main не режется: %s" % msg)
            return rebased, lines, bad
        joined = os.path.join(d, "joined.html")
        rc, msg = py(d, "tools/split.py", "--join", setd, "--out", joined)
        same = rc == 0 and open(joined, "rb").read() == open(page, "rb").read()
        nfiles = sum(len(fs) for _, _, fs in os.walk(setd))
        if not same:
            bad.append("самопроверка: склейка набора не равна index.html origin/main (%s)" % msg)
        else:
            lines.append("index.html origin/main цельный и режется: файлов: %d, склейка байт в байт, %.1f с"
                         % (nfiles, time.time() - t))
    return rebased, lines, bad


def out_raw(root, *args):
    r = subprocess.run(["git", "-C", root, *args], capture_output=True, env=os.environ, timeout=300)
    if r.returncode:
        raise Refuse("git %s: %s" % (" ".join(args), r.stderr.decode("utf-8", "replace").strip()), "проверь origin/main")
    return r.stdout.decode("utf-8")


def check(root):
    print("Проверка перед окном тишины: %s" % root)
    items = []   # (состояние, текст)

    def item(state, text):
        items.append((state, text))
        print("  [%s] %s" % (state, text))

    bad, warn, _ = tree_state(root)
    item("не готово" if bad else "готово", "1. Ветка %s, рабочий каталог чист%s" % (BRANCH, ": " + "; ".join(bad) if bad else ""))
    for w in warn:
        item("внимание", "   " + w)
    try:
        n, touched, mine, own = origin_state(root)
        item("готово", "2. git fetch origin: в origin/main после ветки — %s, из них index.html тронули %s "
             "(их переживёт rebase); у ветки своих коммитов — %d" % (commits_word(n), commits_word(touched), mine))
        if own:
            item("внимание", "   ветка сама меняет index.html, js/ или css/ — разрез ждёт цельный index.html origin/main")
        rebased, lines, sbad = try_split(root)
        item("готово" if rebased else "не готово", "3. " + (lines[0] if rebased else sbad[0]))
        rest = [b for b in sbad if not b.startswith("rebase")]
        item("не готово" if rest else "готово", "4. " + ("; ".join(rest) if rest else lines[-1]))
    except Refuse as e:
        item("не готово", "2–4. %s — %s" % (e.what, e.todo))
    busy, lines, other = lock_info(root)
    item("не готово" if busy else "готово", "5. %s" % lines[0])
    for l in lines[1:]:
        print("       " + l)
    if busy:
        print("       Замок держит другая сессия. Снять его может только владелец, в своём терминале: "
              "python3 tools/index_lock.py release --force")
    if other:
        item("не готово", "   правки index.html без push в других рабочих каталогах: отправить до окна или отказаться: "
             + ", ".join("%s (%s)" % (o["path"], o["branch"] or "без ветки") for o in other))
    print("  [оценка] 6. Время окна: " + ESTIMATE)
    print()
    print(TEAM_BEFORE)
    print()
    print(TEAM_AFTER)
    nb = sum(1 for s, _ in items if s == "не готово")
    print("\nИтог: %s" % ("готово к окну" if not nb else "не готово — пунктов: %d" % nb))
    return 1 if nb else 0


# ── Проверки в браузере ───────────────────────────────────────────────────
def log_name(argv, suffix=""):
    base = os.path.basename(argv[0]).rsplit(".", 1)[0] + "".join(a for a in argv[1:] if a.startswith("-"))
    return base + suffix + ".log"


def run_logged(argv, cwd, logpath):
    """Команда tools/… через python3; полный вывод — в logpath. Код выхода."""
    with open(logpath, "w", encoding="utf-8") as f:
        r = subprocess.run([sys.executable, *argv], cwd=cwd, stdout=f, stderr=subprocess.STDOUT, text=True,
                           env=os.environ, timeout=4 * 3600)
    return r.returncode


def summary(logpath, limit=15):
    try:
        lines = open(logpath, encoding="utf-8", errors="replace").read().splitlines()
    except OSError:
        return []
    picked = [l for l in lines if "RESULT" in l or re.match(r"\s*FAIL\b", l)]
    return picked[:limit] or lines[-3:]


class BrowserResult:
    def __init__(self, ok, text, rows):
        self.ok, self.text, self.rows = ok, text, rows


def browser_checks(work, base, logdir, runner, checks, base_copy):
    """Шаги 8–9: проверки СТРОГО по одной; упавшая — та же проверка на BASE (цельная страница) во временной
    копии: упала и там — «было и до разреза», прошла — «сломал разрез» (отказ)."""
    rows, notes, broke = [], [], []
    for argv in checks:
        name = " ".join(argv)
        t = time.time()
        print("[%s]   %s …" % (now(), name), flush=True)
        lp = os.path.join(logdir, log_name(argv))
        code = runner(argv, work, lp)
        rows.append((name, code, time.time() - t))
        for l in summary(lp):
            print("        " + l)
        if code == 0:
            continue
        print("[%s]   %s упала (код %d) — та же проверка на BASE %s (цельная страница)" % (now(), name, code, base[:12]))
        t = time.time()
        bl = os.path.join(logdir, log_name(argv, "-base"))
        with base_copy(base) as bd:
            bcode = runner(argv, bd, bl)
        rows.append((name + " (BASE)", bcode, time.time() - t))
        for l in summary(bl):
            print("        " + l)
        if bcode:
            notes.append("%s: было и до разреза (на BASE тоже код %d) — не мешает" % (name, bcode))
        else:
            broke.append("%s: сломал разрез (на BASE прошла, на разрезе код %d; журнал %s)" % (name, code, lp))
    text = "; ".join(broke + notes) or "все проверки в браузере прошли"
    return BrowserResult(not broke, text, rows)


# ── Окно ──────────────────────────────────────────────────────────────────
def cmd_list(env_name, default):
    v = os.environ.get(env_name)
    return json.loads(v) if v else default


CHANGES = """
## Разрез index.html на набор файлов (окно тишины, {date})

- **Основной макет — набор файлов.** `index.html` (разметка и теги), `css/app.css` и {njs} `js/` по порядку тегов. Разрез сделал `tools/split.py` по карте `tools/split_map.json`. Код не менялся: `python3 tools/split.py --join . --out <файл>` даёт прежний `index.html` байт в байт.
- **Метки `?v=`** на тегах `js/` и `css/` ставит `python3 tools/stamp.py` (в Claude Code — хук меток). `check_ui` отказывает, если метка устарела.
- **Цельные прототипы** (`index_NN*.html`, начатые до разреза) не режутся. Перенос такого прототипа идёт через склейку: `split.py --join`, diff прототипа поверх, разрез обратно (скилл `proto-promote`).
- Подробно — `docs/split-plan.md`; инструкция на окно — `docs/split-window.md`.
"""


class Window:
    def __init__(self, root, dry, browser):
        self.root, self.dry, self.browser = root, dry, browser
        self.rows = []
        stamp_ = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        self.logdir = os.path.join(tmp_base(), "split-window-%s%s" % (stamp_, "-dry" if dry else ""))
        os.makedirs(self.logdir, exist_ok=True)
        self.work = root
        self.base = None
        self.restore = False

    @contextlib.contextmanager
    def step(self, title):
        print("[%s] %s" % (now(), title), flush=True)
        t = time.time()
        try:
            yield
        except Refuse:
            self.rows.append((title, 1, time.time() - t))
            raise
        self.rows.append((title, 0, time.time() - t))
        print("        код 0, %.1f с" % (time.time() - t))

    def table(self):
        print("\nШаги:")
        for title, code, sec in self.rows:
            print("  %-62s код %-3d %7.1f с" % (title[:62], code, sec))

    def back_to_whole(self):
        """Вернуть цельный index.html после сбоя разреза: .superpowers/ и index.html.fn не трогать."""
        git(self.work, "checkout", "--", ".")
        git(self.work, "clean", "-fdq", "--", "js", "css")

    def logged(self, argv):
        lp = os.path.join(self.logdir, log_name(argv))
        t = time.time()
        code = run_logged(argv, self.work, lp)
        return code, time.time() - t, lp

    def run(self):
        root = self.root
        with self.step("1. Ветка, рабочий каталог, замок"):
            bad, warn, untracked = tree_state(root)
            for w in warn:
                print("        внимание: " + w)
            mine = [u for u in untracked if u.split("/")[0] in ("js", "css") or u in ("js/", "css/")]
            if bad or mine:
                raise Refuse("; ".join(bad + ["неотслеживаемые файлы в js/ или css/: %s" % ", ".join(mine)] * bool(mine)),
                             "закоммить или убери правки, перейди на ветку %s и повтори run" % BRANCH)
            busy, lines, other = lock_info(root)
            for l in lines:
                print("        " + l)
            if busy and not self.dry:
                raise Refuse("замок ядра держит другая сессия: %s" % lines[0],
                             "договорись с ней; снять чужой замок может только владелец, в своём терминале: "
                             "python3 tools/index_lock.py release --force")
            if busy:
                print("        репетиция: замок не берётся, чужой замок не мешает")
            if other:
                print("        внимание: эти правки index.html без push после окна сами не наложатся")
        if not self.dry:
            with self.step("2. Взять замок ядра"):
                ok, msg = index_lock.take(root, LOCK_WHAT)
                print("        " + msg)
                if not ok:
                    raise Refuse(msg, "python3 tools/index_lock.py status — кто держит; снять чужой замок может "
                                      "только владелец: python3 tools/index_lock.py release --force")
        else:
            print("[%s] 2. Замок: репетиция — не берётся" % now())
        stack = contextlib.ExitStack()
        with stack:
            if self.dry:
                self.work = stack.enter_context(worktree(root, "HEAD", "split-window-dry-"))
                print("        репетиция во временном worktree: %s" % self.work)
            self.window()
        return 0

    def window(self):
        root, w = self.root, self.work
        with self.step("3. git fetch origin && git rebase origin/main"):
            r = git(root, "fetch", "origin", timeout=600)
            if r.returncode:
                raise Refuse("git fetch origin: %s" % r.stderr.strip(), "проверь сеть и повтори run")
            r = git(w, "rebase", "origin/main", timeout=600)
            if r.returncode:
                git(w, "rebase", "--abort")
                raise Refuse("rebase на origin/main — конфликт: %s" % (r.stdout + r.stderr).strip()[-500:],
                             "rebase отменён (git rebase --abort). Сведи конфликт в ветке руками и повтори run")
        with self.step("4. BASE — коммит до разреза"):
            self.base = out(w, "rev-parse", "HEAD")
            print("        BASE %s" % self.base)
        with self.step("5. Разрез, метки, самопроверка"):
            with open(os.path.join(w, "index.html"), encoding="utf-8") as f:
                if '<script src="js/' in f.read():
                    raise Refuse("index.html уже разрезан", "разрез уже сделан: смотри git log; run не нужен")
            for argv in (["tools/split.py", "index.html", "--out", "."], ["tools/stamp.py"],
                         ["tools/check_split.py"], ["tools/check_set.py"]):
                code, sec, lp = self.logged(argv)
                print("        %-40s код %d, %.1f с" % (" ".join(argv), code, sec))
                if code:
                    tail = summary(lp, 8)
                    self.back_to_whole()
                    raise Refuse("%s — код %d: %s" % (argv[0], code, " | ".join(tail)),
                                 "рабочий каталог вернулся к цельному index.html (git checkout -- . && git clean -fd js css); "
                                 "полный вывод — %s. Поправь карту или инструмент в ветке и повтори run" % lp)
        with self.step("6. Коммит разреза и CHANGES.md"):
            njs = len([f for f in os.listdir(os.path.join(w, "js")) if f.endswith(".js")])
            ch = os.path.join(w, "CHANGES.md")
            text = open(ch, encoding="utf-8").read() if os.path.exists(ch) else "# Что изменилось в `index.html`\n"
            add = CHANGES.format(date=datetime.date.today().isoformat(), njs=files_word(njs))
            with open(ch, "w", encoding="utf-8", newline="\n") as f:
                f.write(text.rstrip("\n") + "\n" + add)
            git(w, "add", "--", "index.html", "css", "js", "CHANGES.md", check=True)
            r = subprocess.run(["git", "-C", w, "commit", "-q", "-F", "-"], input=commit_message(njs), text=True,
                               capture_output=True, env=os.environ, timeout=300)
            if r.returncode:
                git(w, "reset", "-q")
                self.back_to_whole()
                raise Refuse("git commit: %s" % (r.stderr or r.stdout).strip(),
                             "рабочий каталог вернулся к цельному index.html; проверь git config и повтори run")
            print("        коммит %s" % out(w, "rev-parse", "--short=12", "HEAD"))
        with self.step("7. Самотесты без браузера, по одному"):
            fails = []
            for argv in cmd_list("SPLIT_WINDOW_SELFTESTS", SELFTESTS):
                code, sec, lp = self.logged(argv)
                print("        %-40s код %d, %.1f с" % (" ".join(argv), code, sec))
                if code:
                    fails.append("%s (код %d, журнал %s)" % (" ".join(argv), code, lp))
            if fails:
                raise Refuse("самотесты упали: " + "; ".join(fails), self.undo_hint())
        if self.browser:
            with self.step("8–9. Проверки в браузере по одной; эталон на BASE — только при сбое"):
                res = browser_checks(w, self.base, self.logdir, run_logged, cmd_list("SPLIT_WINDOW_BROWSER", BROWSER),
                                     lambda sha: worktree(self.root, sha, "split-window-base-"))
                print("        " + res.text)
                if not res.ok:
                    raise Refuse(res.text, self.undo_hint())
        else:
            print("[%s] 8–9. Проверки в браузере пропущены (--no-browser)" % now())

    def undo_hint(self):
        if self.dry:
            return "репетиция: ветка не менялась; журнал — %s" % self.logdir
        return ("ничего не отправлено. Откат разреза: git reset --hard %s (из %s); замок держит эта сессия — "
                "python3 tools/index_lock.py release, если окно отменено. Журнал — %s" % (self.base, self.root, self.logdir))


def run(root, dry=False, browser=True):
    win = Window(root, dry, browser)
    print("Окно тишины: %s%s. Журнал: %s" % ("РЕПЕТИЦИЯ (--dry-run), " if dry else "", root, win.logdir))
    try:
        win.run()
    except Refuse as e:
        win.table()
        print("\nОТКАЗ. Ничего не отправлено.")
        print("Что случилось: " + e.what)
        print("Что делать: " + e.todo)
        print("Журнал: " + win.logdir)
        return 1
    win.table()
    print("\nЖурнал: " + win.logdir)
    if dry:
        print("Репетиция прошла: ветка %s не менялась, временный worktree удалён, замок не брали." % BRANCH)
        return 0
    print("\nГотово. Ничего не отправлено. Владельцу, из каталога %s:" % root)
    print("  git push origin HEAD:main")
    print("  python3 tools/split_window.py verify")
    print("Откат до push: git reset --hard %s" % win.base)
    print("Замок ядра не снят: его снимет verify после push.")
    return 0


# ── После push ────────────────────────────────────────────────────────────
def fetch_url(url, timeout=20):
    """(код ответа, текст). Нет ответа — (0, причина)."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"Cache-Control": "no-cache"}),
                                    timeout=timeout) as r:
            return (r.getcode() or 200), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except (urllib.error.URLError, OSError, ValueError) as e:
        return 0, str(e)


def stamps(html):
    return dict(STAMP_TAG_RE.findall(html))


def verify(root, fetch=fetch_url, base_url=None, wait=PAGES_WAIT, interval=PAGES_EVERY, sleep=time.sleep):
    base_url = base_url or os.environ.get("SPLIT_WINDOW_PAGES") or PAGES
    print("Проверка после push: %s" % root)
    try:
        r = git(root, "fetch", "origin", timeout=600)
        if r.returncode:
            raise Refuse("git fetch origin: %s" % r.stderr.strip(), "проверь сеть и повтори verify")
        sha = git(root, "log", "-1", "--format=%H", "-F", "--grep=" + MSG_HEAD, "HEAD").stdout.strip()
        if not sha:
            raise Refuse("в ветке нет коммита разреза", "сначала python3 tools/split_window.py run")
        if git(root, "merge-base", "--is-ancestor", sha, "origin/main").returncode:
            raise Refuse("push ещё не прошёл: коммита разреза %s нет в origin/main" % sha[:12],
                         "из каталога %s: git push origin HEAD:main, затем снова verify" % root)
        print("[%s] 1. origin/main содержит коммит разреза %s" % (now(), sha[:12]))
        want = [stamps(out_raw(root, "show", "%s:index.html" % sha)), stamps(out_raw(root, "show", "origin/main:index.html"))]
        url = base_url.rstrip("/") + "/index.html"
        t0 = time.time()
        while True:
            code, text = fetch(url, timeout=20)
            got = stamps(text) if code == 200 else {}
            if code == 200 and '<script src="js/boot.js?v=' in text and got in want:
                break
            why = ("код %d" % code if code != 200 else "нет js/boot.js?v=" if "js/boot.js?v=" not in text
                   else "метки не совпадают с коммитом разреза")
            if time.time() - t0 + interval >= wait:
                raise Refuse("Pages ещё показывает старую страницу (%s, ждали %d с): %s" % (why, wait, url),
                             "подожди ещё (кэш Pages — до 10 мин) и повтори verify. Если Pages показал ошибку, а "
                             "новые файлы ещё никто не правил, — откат: git revert %s, затем git push origin HEAD:main"
                             % sha[:12])
            print("[%s]    Pages: %s — жду %d с" % (now(), why, interval), flush=True)
            sleep(interval)
        print("[%s] 2. Pages отдаёт разрезанную страницу, метки совпадают" % now())
        js = "js/start.js" if "js/start.js" in got else sorted(k for k in got if k.startswith("js/"))[0]
        jurl = base_url.rstrip("/") + "/%s?v=%s" % (js, got[js])
        code, _ = fetch(jurl, timeout=20)
        if code != 200:
            raise Refuse("%s — код %d" % (jurl, code),
                         "подожди минуту и повтори verify. Не помогло — откат: git revert %s, затем push" % sha[:12])
        print("[%s]    %s — код 200" % (now(), jurl))
    except Refuse as e:
        print("\nОТКАЗ.")
        print("Что случилось: " + e.what)
        print("Что делать: " + e.todo)
        return 1
    good, msg = index_lock.release(root)
    print("[%s] 3. %s" % (now(), msg))
    print()
    print(TEAM_AFTER)
    return 0


VERIFY_HELP = """после push: origin/main содержит коммит разреза, Pages отдаёт разрезанную страницу с теми же метками
(ждёт до 10 мин, раз в 30 с), js/start.js отвечает 200; затем снимает замок ядра и печатает сообщение команде.

Откат после push (Pages показал ошибку, новые файлы ещё никто не правил):
  git revert <коммит разреза> && git push origin HEAD:main
Коммит разреза: git log -1 --format=%h -F --grep="Макет: разрез index.html на набор файлов"."""


def main(argv):
    ap = argparse.ArgumentParser(prog="split_window.py", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd")
    sub.add_parser("check", help="до окна, только чтение", description="до окна, только чтение: готово / не готово, код 1 — что-то мешает")
    pr = sub.add_parser("run", help="в окне: разрез и проверки", formatter_class=argparse.RawDescriptionHelpFormatter,
                        description="в окне: rebase, разрез, метки, коммит, самотесты, проверки в браузере по одной; "
                                    "ничего не пушит, замок не снимает (его снимет verify)")
    pr.add_argument("--no-browser", action="store_true", help="без проверок в браузере (шаги 8–9)")
    pr.add_argument("--dry-run", action="store_true", help="во временном worktree: ветка не меняется, замок не берётся")
    sub.add_parser("verify", help="после push: Pages и замок", description=VERIFY_HELP,
                   formatter_class=argparse.RawDescriptionHelpFormatter)
    a = ap.parse_args(argv)
    root = index_lock.toplevel(os.getcwd()) or ROOT
    if a.cmd == "check":
        return check(root)
    if a.cmd == "run":
        return run(root, dry=a.dry_run, browser=not a.no_browser)
    if a.cmd == "verify":
        return verify(root)
    ap.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
