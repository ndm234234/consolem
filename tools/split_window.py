#!/usr/bin/env python3
"""Окно тишины: разрез index.html на набор файлов в ветке split-files (docs/split-window.md).

  python3 tools/split_window.py check                         до окна, только чтение: готово / не готово
  python3 tools/split_window.py run [--no-browser] [--dry-run]  в окне: rebase, правка labelPass, разрез, коммит, проверки
  python3 tools/split_window.py push-retry                    push отклонён: rebase на новый origin/main и проверки снова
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
import signal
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
SPLIT_GREP = "^Макет: разрез index.html на набор файлов"   # не находит «Revert "Макет: разрез …"»
LOCK_WHAT = "разрез index.html"
# Правка labelPass перед разрезом: между файлами набора браузер рисует кадр, и проход подписей ставит пустой
# кнопке ассистента aria-label, который потом не снимает. Патч — против цельного index.html.
LABEL_PATCH = "tools/split_window_labelpass.patch"
LABEL_MARK = "if(x.dataset.tipLabel&&!iconOnly(x))"
LABEL_MSG = ("Макет: подпись кнопки-значка снимается, когда у кнопки появились слова — иначе после разреза на набор "
             "файлов кнопка ассистента в шапке читается «Ассистент (Ctrl+I)» вместо статуса")
# неотслеживаемые файлы, которые окно не трогает и не коммитит
KEEP_UNTRACKED = ("index.html.fn", ".superpowers/")
WINDOW_PATHS = ("index.html", "js", "css")
# Самотесты шага 7: держать в согласии с api/TESTS.md §13 («Проверки самих инструментов») и check_outline, check_api
SELFTESTS = [["tools/check_page_set.py"], ["tools/check_check_set.py"], ["tools/check_check_cards.py"],
             ["tools/check_split.py"], ["tools/check_proto.py"], ["tools/check_build_webui.py"],
             ["tools/check_page_tools.py"], ["tools/check_stamp_hook.py"], ["tools/index_lock.py", "--selftest"],
             ["tools/check_outline.py"], ["tools/check_api.py"]]
BROWSER = [["tools/check_ui.py"], ["tools/check_perf.py", "--quick"], ["tools/check_webui.py"]]
# с: сколько ждать одну проверку; дольше — зависла. Репетиция 2026-12-04: check_ui ~8 мин, check_perf --quick ~2,5 мин,
# check_webui ~15 мин
TIMEOUTS = {"check_ui.py": 40 * 60, "check_perf.py": 10 * 60, "check_webui.py": 35 * 60}
DEFAULT_TIMEOUT = 30 * 60
PAGES_WAIT = 600        # с: сколько ждать Pages после push
PAGES_EVERY = 30        # с: как часто спрашивать
STAMP_TAG_RE = re.compile(r"""(?:src|href)\s*=\s*["']((?:js|css|cards)/[^"'?#>\s]+)\?v=([0-9a-fA-F]+)["']""")

ESTIMATE = ("по репетиции 2026-12-04: шаги 1–7 (rebase, разрез, самотесты) — ~1,5 мин; check_ui — ~8 мин; "
            "check_perf --quick — ~2,5 мин; check_webui — ~15 мин и при падении ещё ~15 мин на эталон (сейчас он "
            "падает и на цельной странице — 15 FAIL, было до разреза). Итого ~40–45 мин; push и Pages — ещё 5–10 мин.")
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
PUSH_REJECTED = ("Push отклонён (origin/main ушёл вперёд): python3 tools/split_window.py push-retry — fetch, rebase, "
                 "самотесты и check_set снова; затем push и verify. Если новые коммиты тронули index.html, js/ или css/, "
                 "окно нарушено: push-retry остановится — спроси команду.")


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


def dur(sec):
    return "%d мин" % (sec // 60) if sec >= 60 else "%d с" % sec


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


def commit(cwd, msg):
    r = subprocess.run(["git", "-C", cwd, "commit", "-q", "-F", "-"], input=msg, text=True, capture_output=True,
                       env=os.environ, timeout=300)
    return r.returncode, (r.stderr or r.stdout).strip()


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


def rebase_in_progress(work):
    r = git(work, "rev-parse", "--git-dir")
    if r.returncode:
        return False
    gd = os.path.join(work, r.stdout.strip())
    return any(os.path.exists(os.path.join(gd, d)) for d in ("rebase-merge", "rebase-apply"))


def find_split_commit(root, ref="HEAD"):
    return git(root, "log", "-1", "--format=%H", "-E", "--grep=" + SPLIT_GREP, ref).stdout.strip()


def window_start(root, split):
    """Начало окна для отката: коммит под правкой labelPass, если она прямо под разрезом, иначе под разрезом."""
    below = out(root, "rev-parse", split + "~1")
    if git(root, "log", "-1", "--format=%s", below).stdout.strip() == LABEL_MSG:
        below = out(root, "rev-parse", below + "~1")
    return below


def already_split(root, split):
    b0 = window_start(root, split)
    return ("повторный run не нужен. Либо продолжай: повтори упавшую проверку руками (python3 tools/check_ui.py, "
            "python3 tools/check_perf.py --quick или python3 tools/check_webui.py; журнал — в каталоге прошлого run), "
            "прошла — git push origin HEAD:main. Либо откат: git log --oneline -3 — коммит под правкой labelPass "
            "(сейчас %s), git reset --hard %s и снова run" % (b0[:12], b0))


# ── Проверки до окна ─────────────────────────────────────────────────────
def tree_state(root):
    """(беды, предупреждения, неотслеживаемые) рабочего каталога для п. 1."""
    bad, warn = [], []
    if rebase_in_progress(root):
        bad.append("в каталоге не закончен rebase: git rebase --abort (или доведи его до конца)")
    br = git(root, "branch", "--show-current").stdout.strip()
    if br != BRANCH:
        bad.append("текущая ветка «%s», нужна %s" % (br or "без ветки", BRANCH))
    untracked = []
    parts = git(root, "status", "--porcelain", "-z").stdout.split("\0")
    i = 0
    while i < len(parts):
        t = parts[i]
        i += 1
        if len(t) < 4:
            continue
        code, path = t[:2], t[3:]
        if code[0] in "RC":
            i += 1                                    # у переименования следом — прежний путь
        if code == "??":
            if path in KEEP_UNTRACKED or any(path.startswith(k) for k in KEEP_UNTRACKED if k.endswith("/")):
                continue
            untracked.append(path)
        else:
            bad.append("изменён и не закоммичен: %s" % path)
    if untracked:
        warn.append("неотслеживаемые файлы (окно их не коммитит): %s" % ", ".join(untracked))
    return bad, warn, untracked


def lock_info(root):
    """(занят ли другим, строки status, правки без push в других каталогах, ошибка чтения или None)."""
    try:
        p = index_lock.lock_path(root)
        if os.path.exists(p) and index_lock.read_lock(root) is None:
            return False, [], [], "замок не прочитан: файл %s есть, но это не замок (испорчен?)" % p
        lk, free, why = index_lock.lock_state(root)
        lines = index_lock.status(root)
        other = index_lock.pending_elsewhere(root)
    except Exception as e:  # noqa: BLE001 — замок не должен ронять проверку трассировкой
        return False, [], [], "замок не прочитан: %s" % e
    return (lk is not None and not free), lines, other, None


def own_lock(root):
    """Замок ядра держит этот рабочий каталог (по факту, а не по памяти run)."""
    try:
        lk = index_lock.read_lock(root)
        return bool(lk) and lk.get("owner") == index_lock.toplevel(root)
    except Exception:  # noqa: BLE001
        return False


def pending_text(other):
    return ", ".join("%s (%s)" % (o["path"], o["branch"] or "без ветки") for o in other)


def origin_state(root):
    """git fetch origin и что пришло в origin/main после ветки."""
    r = git(root, "fetch", "origin", timeout=600)
    if r.returncode:
        raise Refuse("git fetch origin: %s" % r.stderr.strip(), "проверь сеть и доступ к origin, повтори")
    mb = out(root, "merge-base", "HEAD", "origin/main")
    n = int(out(root, "rev-list", "--count", "%s..origin/main" % mb))
    touched = int(out(root, "rev-list", "--count", "%s..origin/main" % mb, "--", "index.html"))
    mine = int(out(root, "rev-list", "--count", "origin/main..HEAD"))
    own_index = bool(out(root, "diff", "--name-only", mb, "HEAD", "--", *WINDOW_PATHS))
    return n, touched, mine, own_index


def label_state_text(text, patch):
    """Правка labelPass для цельного текста index.html: ("есть" | "ляжет" | "не ляжет", подробность)."""
    if LABEL_MARK in text:
        return "есть", ""
    if not os.path.isfile(patch):
        return "не ляжет", "нет файла %s" % patch
    d = tempfile.mkdtemp(prefix="split-window-label-", dir=tmp_base())
    try:
        with open(os.path.join(d, "index.html"), "w", encoding="utf-8", newline="") as f:
            f.write(text)
        env = dict(os.environ, GIT_CEILING_DIRECTORIES=os.path.dirname(d))   # не искать репозиторий выше
        r = subprocess.run(["git", "apply", "--check", patch], cwd=d, capture_output=True, text=True, env=env, timeout=60)
        return ("ляжет", "") if r.returncode == 0 else ("не ляжет", (r.stderr or r.stdout).strip())
    finally:
        shutil.rmtree(d, ignore_errors=True)


LABEL_TEXT = {"есть": "есть в origin/main", "ляжет": "нет — run внесёт отдельным коммитом",
              "не ляжет": "патч не ложится — внести руками (%s) и закоммитить до окна" % LABEL_PATCH}


def try_split(root):
    """п. 3–4: rebase во временной копии и разрез index.html origin/main. (rebase прошёл?, строки, беды, labelPass)."""
    lines, bad = [], []
    with worktree(root, "HEAD", "split-window-check-") as d:
        r = git(d, "rebase", "origin/main")
        rebased = r.returncode == 0
        if not rebased:
            git(d, "rebase", "--abort")
            bad.append("rebase ветки на origin/main — конфликт: %s" % ((r.stdout + r.stderr).strip().splitlines() or ["?"])[-1])
        else:
            lines.append("rebase ветки на origin/main во временной копии — без конфликтов")
        text = out_raw(root, "show", "origin/main:index.html")
        label = label_state_text(text, os.path.join(TOOLS, os.path.basename(LABEL_PATCH)))
        page = os.path.join(d, "origin-main-index.html")
        with open(page, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        if '<script src="js/' in text:
            bad.append("index.html на origin/main уже разрезан")
            return rebased, lines, bad, label
        setd = os.path.join(d, "set-out")
        t = time.time()
        rc, msg = py(d, "tools/split.py", page, "--out", setd)
        if rc:
            bad.append("index.html origin/main не режется: %s" % msg)
            return rebased, lines, bad, label
        joined = os.path.join(d, "joined.html")
        rc, msg = py(d, "tools/split.py", "--join", setd, "--out", joined)
        same = rc == 0 and open(joined, "rb").read() == open(page, "rb").read()
        nfiles = sum(len(fs) for _, _, fs in os.walk(setd))
        if not same:
            bad.append("самопроверка: склейка набора не равна index.html origin/main (%s)" % msg)
        else:
            lines.append("index.html origin/main цельный и режется: файлов: %d, склейка байт в байт, %.1f с"
                         % (nfiles, time.time() - t))
    return rebased, lines, bad, label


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
        rebased, lines, sbad, (lstate, ldetail) = try_split(root)
        item("готово" if rebased else "не готово", "3. " + (lines[0] if rebased else sbad[0]))
        rest = [b for b in sbad if not b.startswith("rebase")]
        item("не готово" if rest else "готово", "4. " + ("; ".join(rest) if rest else lines[-1]))
        item("не готово" if lstate == "не ляжет" else "готово",
             "4а. Правка подписи кнопки-значка (labelPass): " + LABEL_TEXT[lstate] + (" — " + ldetail if ldetail else ""))
    except Refuse as e:
        item("не готово", "2–4. %s — %s" % (e.what, e.todo))
    busy, lines, other, err = lock_info(root)
    if err:
        item("не готово", "5. " + err)
    else:
        item("не готово" if busy else "готово", "5. %s" % lines[0])
        for l in lines[1:]:
            if not other or not (l.startswith("Правки index.html без push") or l.startswith("  ")):
                print("       " + l)
        if busy:
            print("       Снять чужой замок может только владелец, в своём терминале: "
                  "python3 tools/index_lock.py release --force")
    if other:
        item("не готово", "   правки index.html без push в других рабочих каталогах — отправить до окна или "
             "отказаться: " + pending_text(other))
    print("  [оценка] 6. Время окна: " + ESTIMATE)
    print()
    print(TEAM_BEFORE)
    print()
    print(TEAM_AFTER)
    nb = sum(1 for s, _ in items if s == "не готово")
    print("\nИтог: %s" % ("готово к окну" if not nb else "не готово — пунктов: %d" % nb))
    return 1 if nb else 0


# ── Проверки по одной ─────────────────────────────────────────────────────
def log_name(argv, suffix=""):
    base = os.path.basename(argv[0]).rsplit(".", 1)[0] + "".join(a for a in argv[1:] if a.startswith("-"))
    return base + suffix + ".log"


def _kill(p, grace=5):
    """Остановить проверку с потомками: сначала SIGTERM группе — node (check_perf.mjs) по нему закрывает свой
    Chrome (тот в своей сессии, SIGKILL группы до него не дойдёт); через grace с — SIGKILL."""
    for sig, wait in ((signal.SIGTERM, grace), (signal.SIGKILL, None)):
        try:
            os.killpg(p.pid, sig)
        except OSError:
            p.terminate() if sig == signal.SIGTERM else p.kill()
        try:
            p.wait(timeout=wait)
            return
        except subprocess.TimeoutExpired:
            continue


def run_logged(argv, cwd, logpath, timeout=None, after=None):
    """Команда tools/… через python3; полный вывод — в logpath. Код выхода. Не закончилась за timeout
    (по умолчанию TIMEOUTS по имени скрипта) — процесс с потомками убит, Refuse с журналом."""
    if timeout is None:
        timeout = TIMEOUTS.get(os.path.basename(argv[0]), DEFAULT_TIMEOUT)
    with open(logpath, "w", encoding="utf-8") as f:
        p = subprocess.Popen([sys.executable, *argv], cwd=cwd, stdout=f, stderr=subprocess.STDOUT, env=os.environ,
                             start_new_session=True)
        try:
            return p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            _kill(p)
            raise Refuse("%s не закончилась за %s — зависла?" % (" ".join(argv), dur(timeout)),
                         "журнал — %s. Повтори одну эту проверку руками: python3 %s (из %s); %s"
                         % (logpath, " ".join(argv), cwd, after or "снова зависла — окно отменить"))
        except BaseException:
            _kill(p)
            raise


def summary(logpath, limit=15):
    try:
        lines = open(logpath, encoding="utf-8", errors="replace").read().splitlines()
    except OSError:
        return []
    picked = [l for l in lines if "RESULT" in l or re.match(r"\s*FAIL\b", l)]
    return picked[:limit] or lines[-3:]


def fail_set(logpath):
    """Строки FAIL журнала; числа (время, номера попыток) не в счёт."""
    try:
        lines = open(logpath, encoding="utf-8", errors="replace").read().splitlines()
    except OSError:
        return set()
    return {re.sub(r"\d+", "#", l.strip()) for l in lines if re.match(r"\s*FAIL\b", l)}


class BrowserResult:
    def __init__(self, ok, text, rows):
        self.ok, self.text, self.rows = ok, text, rows


def browser_checks(work, base, logdir, runner, checks, base_copy):
    """Шаги 8–9: проверки СТРОГО по одной; упавшая — та же проверка на BASE (цельная страница) во временной
    копии. Сравниваются строки FAIL: на BASE прошла или на разрезе лишние FAIL — «сломал разрез»; те же —
    «было и до разреза»; иначе — «неясно» (тоже отказ)."""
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
        fs, fb = fail_set(lp), fail_set(bl)
        if bcode == 0:
            broke.append("%s: сломал разрез (на BASE прошла, на разрезе код %d; журнал %s)" % (name, code, lp))
        elif fs and fs == fb:
            notes.append("%s: было и до разреза (на BASE те же FAIL) — не мешает" % name)
        elif fs - fb and not fb - fs:
            broke.append("%s: сломал разрез (на разрезе лишние FAIL: %s; журналы %s, %s)"
                         % (name, "; ".join(sorted(fs - fb))[:300], lp, bl))
        else:
            broke.append("%s: неясно — упала на разрезе и на BASE, но FAIL разные; смотри журналы %s и %s" % (name, lp, bl))
    text = "; ".join(broke + notes) or "все проверки в браузере прошли"
    return BrowserResult(not broke, text, rows)


# ── Окно ──────────────────────────────────────────────────────────────────
def cmd_list(env_name, default):
    v = os.environ.get(env_name)
    return json.loads(v) if v else default


CHANGES = """
## Разрез index.html на набор файлов (окно тишины, {date})

- **Основной макет — набор файлов.** `index.html` (разметка и теги), `css/app.css` и {njs} `js/` по порядку тегов. Разрез сделал `tools/split.py` по карте `tools/split_map.json`. Код не менялся: `python3 tools/split.py --join . --out <файл>` даёт прежний `index.html` байт в байт.
{label}- **Метки `?v=`** на тегах `js/` и `css/` ставит `python3 tools/stamp.py` (в Claude Code — хук меток). `check_ui` отказывает, если метка устарела.
- **Цельные прототипы** (`index_NN*.html`, начатые до разреза) не режутся. Перенос такого прототипа идёт через склейку: `split.py --join`, diff прототипа поверх, разрез обратно (скилл `proto-promote`).
- Подробно — `docs/split-plan.md`; инструкция на окно — `docs/split-window.md`.
"""
CHANGES_LABEL = ("- **Перед разрезом — правка `labelPass`** (отдельный коммит): подпись кнопки-значка снимается, когда у "
                 "кнопки появились слова. Иначе после разреза кнопка ассистента в шапке читается «Ассистент (Ctrl+I)».\n")


def run_selftests(work, logdir, label="        "):
    fails = []
    for argv in cmd_list("SPLIT_WINDOW_SELFTESTS", SELFTESTS):
        lp = os.path.join(logdir, log_name(argv))
        t = time.time()
        code = run_logged(argv, work, lp)
        print("%s%-40s код %d, %.1f с" % (label, " ".join(argv), code, time.time() - t), flush=True)
        if code:
            fails.append("%s (код %d, журнал %s)" % (" ".join(argv), code, lp))
    return fails


class Window:
    def __init__(self, root, dry, browser):
        self.root, self.dry, self.browser = root, dry, browser
        self.rows = []
        stamp_ = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        self.logdir = os.path.join(tmp_base(), "split-window-%s%s" % (stamp_, "-dry" if dry else ""))
        os.makedirs(self.logdir, exist_ok=True)
        self.work = root
        self.current = None
        self.base0 = self.base = self.split = self.onto = None
        self.lock_taken = False
        self.label_done = False
        self.pending = []

    @contextlib.contextmanager
    def step(self, title):
        print("[%s] %s" % (now(), title), flush=True)
        self.current = title
        t = time.time()
        try:
            yield
        except BaseException:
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

    def retry_hint(self):
        if self.dry:
            return "репетиция: ветка не менялась"
        return ("прошла — git push origin HEAD:main и verify (run не повторять: разрез уже в ветке); "
                "или откат: git reset --hard %s и снова run" % self.base0)

    def state(self):
        """Состояние и откат по стадии — после отказа или прерывания."""
        print("Состояние: шаг «%s»" % (self.current or "—"))
        if self.dry:
            print("Откат: не нужен — репетиция, ветка %s не менялась, временный worktree удалён." % BRANCH)
            return
        for name, sha in (("BASE0 (начало окна, после rebase)", self.base0),
                          ("BASE (до разреза%s)" % (", после правки labelPass" if self.label_done else ""), self.base),
                          ("коммит разреза", self.split)):
            if sha:
                print("  %s: %s" % (name, sha))
        st = git(self.root, "status", "--short").stdout.rstrip()
        print("  git status --short:" + ("\n" + "\n".join("    " + l for l in st.splitlines()) if st else " чисто"))
        cmds = []
        if rebase_in_progress(self.root):
            cmds.append("git rebase --abort")
        if self.base0:
            cmds.append("git checkout -- . && git clean -fd -- js css && git reset --hard %s" % self.base0)
        print("Откат (из %s):" % self.root)
        if cmds:
            for c in cmds:
                print("  " + c)
            if self.split and self.label_done:
                print("  (только разрез, правку labelPass оставить: git reset --hard %s)" % self.base)
        else:
            print("  не нужен: ветка не менялась")
        if self.lock_taken or own_lock(self.root):
            print("  замок ядра держит эта сессия: python3 tools/index_lock.py release — если окно отменено")

    def run(self):
        root = self.root
        with self.step("1. Ветка, рабочий каталог, замок"):
            bad, warn, untracked = tree_state(root)
            for w in warn:
                print("        внимание: " + w)
            mine = [u for u in untracked if u.split("/")[0] in ("js", "css")]
            if mine:
                bad.append("неотслеживаемые файлы в js/ или css/: %s" % ", ".join(mine))
            if bad:
                todo = ("git rebase --abort, затем повтори run" if rebase_in_progress(root) else
                        "закоммить или убери правки, перейди на ветку %s и повтори run" % BRANCH)
                raise Refuse("; ".join(bad), todo)
            done = find_split_commit(root)
            if done and git(root, "merge-base", "--is-ancestor", done, "origin/main").returncode:
                raise Refuse("разрез уже в ветке: коммит %s, его нет в origin/main" % done[:12], already_split(root, done))
            busy, lines, other, err = lock_info(root)
            if err:
                raise Refuse(err, "python3 tools/index_lock.py status — разберись с файлом замка и повтори run")
            for l in lines:
                print("        " + l)
            if busy and not self.dry:
                raise Refuse("замок ядра держит другая сессия: %s" % lines[0],
                             "договорись с ней; снять чужой замок может только владелец, в своём терминале: "
                             "python3 tools/index_lock.py release --force")
            if busy:
                print("        репетиция: замок не берётся, чужой замок не мешает")
            self.pending = other
            if other:
                print("        внимание: эти правки index.html без push после окна сами не наложатся")
        if not self.dry:
            with self.step("2. Взять замок ядра"):
                try:
                    ok, msg = index_lock.take(root, LOCK_WHAT)
                except Exception as e:  # noqa: BLE001
                    raise Refuse("замок не взят: %s" % e, "python3 tools/index_lock.py status — разберись и повтори run")
                print("        " + msg)
                if not ok:
                    raise Refuse(msg, "python3 tools/index_lock.py status — кто держит; снять чужой замок может "
                                      "только владелец: python3 tools/index_lock.py release --force")
                self.lock_taken = True
        else:
            print("[%s] 2. Замок: репетиция — не берётся" % now())
        with contextlib.ExitStack() as stack:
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
            self.onto = out(root, "rev-parse", "origin/main")
            r = git(w, "rebase", "origin/main", timeout=600)
            if r.returncode:
                git(w, "rebase", "--abort")
                raise Refuse("rebase на origin/main — конфликт: %s" % (r.stdout + r.stderr).strip()[-500:],
                             "rebase отменён (git rebase --abort), ветка как была. Сведи конфликт в ветке руками "
                             "и повтори run")
            self.base0 = out(w, "rev-parse", "HEAD")
            print("        BASE0 %s — начало окна (откат всего окна до push)" % self.base0)
        with self.step("3а. Правка подписи кнопки-значка (labelPass)"):
            with open(os.path.join(w, "index.html"), encoding="utf-8") as f:
                has = LABEL_MARK in f.read()
            if has:
                print("        правка уже есть в index.html — шаг пропущен")
            else:
                r = git(w, "apply", "--check", LABEL_PATCH)
                if r.returncode:
                    raise Refuse("патч labelPass (%s) не ложится на index.html: %s" % (LABEL_PATCH, (r.stderr or r.stdout).strip()),
                                 "внеси правку labelPass руками отдельным коммитом с тем же сообщением и повтори run")
                git(w, "apply", LABEL_PATCH, check=True)
                git(w, "add", "--", "index.html", check=True)
                code, msg = commit(w, "%s\n\n%s\n" % (LABEL_MSG, COAUTHOR))
                if code:
                    git(w, "checkout", "HEAD", "--", "index.html")
                    raise Refuse("git commit правки labelPass: %s" % msg, "проверь git config и повтори run")
                self.label_done = True
                print("        коммит правки %s" % out(w, "rev-parse", "--short=12", "HEAD"))
        with self.step("4. BASE — коммит до разреза"):
            self.base = out(w, "rev-parse", "HEAD")
            print("        BASE %s — эталон для проверок в браузере" % self.base)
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
            add = CHANGES.format(date=datetime.date.today().isoformat(), njs=files_word(njs),
                                 label=CHANGES_LABEL if self.label_done else "")
            with open(ch, "w", encoding="utf-8", newline="\n") as f:
                f.write(text.rstrip("\n") + "\n" + add)
            git(w, "add", "--", "index.html", "css", "js", "CHANGES.md", check=True)
            code, msg = commit(w, commit_message(njs))
            if code:
                git(w, "reset", "-q")
                self.back_to_whole()
                raise Refuse("git commit: %s" % msg,
                             "рабочий каталог вернулся к цельному index.html; проверь git config и повтори run")
            self.split = out(w, "rev-parse", "HEAD")
            print("        коммит %s" % self.split[:12])
        with self.step("7. Самотесты без браузера, по одному"):
            fails = run_selftests(w, self.logdir)
            if fails:
                raise Refuse("самотесты упали: " + "; ".join(fails), "посмотри журнал; ничего не отправлено")
        if self.browser:
            with self.step("8–9. Проверки в браузере по одной; эталон на BASE — только при сбое"):
                after = self.retry_hint()
                res = browser_checks(w, self.base, self.logdir,
                                     lambda a, c, l: run_logged(a, c, l, after=after),
                                     cmd_list("SPLIT_WINDOW_BROWSER", BROWSER),
                                     lambda sha: worktree(self.root, sha, "split-window-base-"))
                print("        " + res.text)
                if not res.ok:
                    raise Refuse(res.text, "ничего не отправлено; разбор — по журналам. Случайный сбой — повтори одну "
                                           "проверку руками; " + after)
        else:
            print("[%s] 8–9. Проверки в браузере пропущены (--no-browser)" % now())
        with self.step("10. origin/main ещё раз (пройдёт ли push)"):
            r = git(root, "fetch", "origin", timeout=600)
            if r.returncode:
                print("        внимание: git fetch origin: %s" % r.stderr.strip())
                return
            new = out(root, "rev-parse", "origin/main")
            if new == self.onto:
                print("        origin/main не ушёл — push должен пройти")
                return
            n = int(out(root, "rev-list", "--count", "%s..%s" % (self.onto, new)))
            touched = out(root, "diff", "--name-only", self.onto, new, "--", *WINDOW_PATHS, "CHANGES.md").split()
            print("        origin/main ушёл вперёд на %s; тронуты: %s" % (commits_word(n), ", ".join(touched) or "ни index.html, ни js/, css/, CHANGES.md"))
            print("        push отклонят: " + PUSH_REJECTED)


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
        win.state()
        print("Журнал: " + win.logdir)
        return 1
    except BaseException as e:  # noqa: BLE001 — Ctrl+C, сбой Chrome, OOM: подсказка вместо трассировки
        win.table()
        print("\nПРЕРВАНО на шаге «%s»: %s. Ничего не отправлено." % (win.current or "—", type(e).__name__ + (": %s" % e if str(e) else "")))
        win.state()
        print("Журнал: " + win.logdir)
        return 130 if isinstance(e, KeyboardInterrupt) else 1
    win.table()
    print("\nЖурнал: " + win.logdir)
    if dry:
        print("Репетиция прошла: ветка %s не менялась, временный worktree удалён, замок не брали." % BRANCH)
        return 0
    print("\nГотово. Ничего не отправлено. Владельцу, из каталога %s:" % root)
    print("  git push origin HEAD:main")
    print("  python3 tools/split_window.py verify")
    print(PUSH_REJECTED)
    print("Откат до push: git reset --hard %s (BASE0 — начало окна%s)"
          % (win.base0, ", до правки labelPass" if win.label_done else ""))
    print("Замок ядра не снят: его снимет verify после push.")
    if win.pending:
        print("Правки index.html без push в других рабочих каталогах — назови их людям, после окна они сами не наложатся:")
        for o in win.pending:
            print("  %s (%s)" % (o["path"], o["branch"] or "без ветки"))
    return 0


# ── Push отклонён ─────────────────────────────────────────────────────────
def push_retry(root):
    stamp_ = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    logdir = os.path.join(tmp_base(), "split-window-%s-retry" % stamp_)
    os.makedirs(logdir, exist_ok=True)
    undo = ("откат: git log --oneline -3 — коммит под правкой labelPass (или под разрезом, если правки нет), "
            "затем git reset --hard <он>")
    print("Push отклонён — снова на origin/main: %s. Журнал: %s" % (root, logdir))
    try:
        r = git(root, "fetch", "origin", timeout=600)
        if r.returncode:
            raise Refuse("git fetch origin: %s" % r.stderr.strip(), "проверь сеть и повтори push-retry")
        sha = find_split_commit(root)
        if not sha:
            raise Refuse("в ветке нет коммита разреза", "сначала python3 tools/split_window.py run")
        if git(root, "merge-base", "--is-ancestor", sha, "origin/main").returncode == 0:
            print("Коммит разреза уже в origin/main: push прошёл. Дальше: python3 tools/split_window.py verify")
            return 0
        bad, warn, _ = tree_state(root)
        if bad:
            raise Refuse("; ".join(bad), "закоммить или убери правки и повтори push-retry")
        if git(root, "merge-base", "--is-ancestor", "origin/main", "HEAD").returncode == 0:
            print("[%s] ветка уже на origin/main: rebase не нужен, проверки — снова" % now())
        else:
            mb = out(root, "merge-base", "HEAD", "origin/main")
            touched = out(root, "diff", "--name-only", mb, "origin/main", "--", *WINDOW_PATHS).split()
            if touched:
                log = out(root, "log", "--oneline", "%s..origin/main" % mb, "--", *WINDOW_PATHS)
                raise Refuse("окно нарушено: в origin/main после начала окна коммиты тронули %s:\n%s"
                             % (", ".join(touched), log),
                             "остановись и спроси автора и владельца: их правку надо переносить через склейку "
                             "(split.py --join), а не rebase. Ветку не трогал")
            print("[%s] origin/main ушёл на %s, index.html, js/, css/ не тронуты" % (now(), commits_word(
                int(out(root, "rev-list", "--count", "%s..origin/main" % mb)))))
            r = git(root, "rebase", "origin/main", timeout=600)
            if r.returncode:
                conflict = git(root, "diff", "--name-only", "--diff-filter=U").stdout.split()
                git(root, "rebase", "--abort")
                raise Refuse("rebase на origin/main — конфликт: %s" % (", ".join(conflict) or (r.stdout + r.stderr).strip()[-300:]),
                             "rebase отменён, ветка как была. CHANGES.md правят все: git rebase origin/main, в CHANGES.md "
                             "сохрани обе записи, git add CHANGES.md, git rebase --continue; затем снова push-retry "
                             "(он прогонит проверки)")
            print("[%s] rebase прошёл, коммит разреза теперь %s" % (now(), find_split_commit(root)[:12]))
        fails = run_selftests(root, logdir, "  ")
        for argv in (["tools/stamp.py", "--check"], ["tools/check_set.py"]):
            lp = os.path.join(logdir, log_name(argv))
            code = run_logged(argv, root, lp)
            print("  %-40s код %d" % (" ".join(argv), code))
            if code:
                fails.append("%s (код %d, журнал %s)" % (" ".join(argv), code, lp))
        if fails:
            raise Refuse("проверки упали: " + "; ".join(fails), "ничего не отправлено; посмотри журнал. " + undo)
    except Refuse as e:
        print("\nОТКАЗ. Ничего не отправлено.")
        print("Что случилось: " + e.what)
        print("Что делать: " + e.todo)
        return 1
    except BaseException as e:  # noqa: BLE001 — Ctrl+C: подсказка вместо трассировки
        print("\nПРЕРВАНО: %s. Ничего не отправлено." % type(e).__name__)
        if rebase_in_progress(root):
            print("  rebase не закончен: git rebase --abort")
        print("  " + undo[0].upper() + undo[1:] + "; или снова push-retry")
        return 130 if isinstance(e, KeyboardInterrupt) else 1
    print("\nГотово. Из каталога %s:" % root)
    print("  git push origin HEAD:main")
    print("  python3 tools/split_window.py verify")
    print("После rebase SHA другие. Откат до push: " + undo + ".")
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
        sha = find_split_commit(root)
        if not sha:
            raise Refuse("в ветке нет коммита разреза", "сначала python3 tools/split_window.py run")
        if git(root, "merge-base", "--is-ancestor", sha, "origin/main").returncode:
            raise Refuse("push ещё не прошёл: коммита разреза %s нет в origin/main" % sha[:12],
                         "из каталога %s: git push origin HEAD:main, затем снова verify. Push отклонён — "
                         "python3 tools/split_window.py push-retry" % root)
        print("[%s] 1. origin/main содержит коммит разреза %s" % (now(), sha[:12]))
        want = [stamps(out_raw(root, "show", "%s:index.html" % sha)), stamps(out_raw(root, "show", "origin/main:index.html"))]
        t0 = time.time()
        while True:
            url = base_url.rstrip("/") + "/index.html?t=%d" % time.time()     # ?t= — мимо кэша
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
    try:
        good, msg = index_lock.release(root)
    except Exception as e:  # noqa: BLE001
        good, msg = False, str(e)
    if not good:
        print("[%s] 3. Pages в порядке, но замок не снят: %s" % (now(), msg))
        print("   Чей замок — python3 tools/index_lock.py status; свой снять: python3 tools/index_lock.py release")
        return 1
    print("[%s] 3. %s" % (now(), msg))
    print()
    print(TEAM_AFTER)
    return 0


VERIFY_HELP = """после push: origin/main содержит коммит разреза, Pages отдаёт разрезанную страницу с теми же метками
(ждёт до 10 мин, раз в 30 с), js/start.js отвечает 200; затем снимает замок ядра и печатает сообщение команде.

Откат после push (Pages показал ошибку, новые файлы ещё никто не правил):
  git revert <коммит разреза> && git push origin HEAD:main
Коммит разреза: git log -1 --format=%h -E --grep="^Макет: разрез index.html на набор файлов"."""


def main(argv):
    ap = argparse.ArgumentParser(prog="split_window.py", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd")
    sub.add_parser("check", help="до окна, только чтение", description="до окна, только чтение: готово / не готово, код 1 — что-то мешает")
    pr = sub.add_parser("run", help="в окне: разрез и проверки", formatter_class=argparse.RawDescriptionHelpFormatter,
                        description="в окне: rebase, правка labelPass, разрез, метки, коммит, самотесты, проверки в "
                                    "браузере по одной; ничего не пушит, замок не снимает (его снимет verify)")
    pr.add_argument("--no-browser", action="store_true", help="без проверок в браузере (шаги 8–9)")
    pr.add_argument("--dry-run", action="store_true", help="во временном worktree: ветка не меняется, замок не берётся")
    sub.add_parser("push-retry", help="push отклонён: rebase и проверки снова",
                   description="push отклонён: fetch, rebase на новый origin/main (если новые коммиты не тронули "
                               "index.html, js/, css/), самотесты без браузера, stamp --check, check_set; печатает push")
    sub.add_parser("verify", help="после push: Pages и замок", description=VERIFY_HELP,
                   formatter_class=argparse.RawDescriptionHelpFormatter)
    a = ap.parse_args(argv)
    root = index_lock.toplevel(os.getcwd()) or ROOT
    if a.cmd == "check":
        return check(root)
    if a.cmd == "run":
        return run(root, dry=a.dry_run, browser=not a.no_browser)
    if a.cmd == "push-retry":
        return push_retry(root)
    if a.cmd == "verify":
        return verify(root)
    ap.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
