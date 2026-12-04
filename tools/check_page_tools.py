#!/usr/bin/env python3
"""Проверка инструментов, которые читают страницу по тексту: check_api.check_prototype,
extract_fixture.page_source (его используют compare_screens.py и extract_fixture.py) и
profile_coverage.page_check (функции экрана по профилю ищутся во всём наборе, не только в HTML).

Что требуется:
  - check_prototype видит константы-данные и ConsolemServer.create/.handle в файлах кода
    разрезанной страницы (js/…), а не только в HTML; на цельной странице итог прежний;
  - страница из истории «КОММИТ:ФАЙЛ» разворачивается из git archive во временный каталог
    вместе со своими js/ и css/, <base> указывает туда: старая страница грузит свой код,
    а не js/ рабочей копии. Простой ФАЙЛ читается из рабочей копии, <base> — корень.

Запуск из корня репозитория:
  python3 tools/check_page_tools.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import contextlib
import io
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
GIT_ENV = dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0="*",
               GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
failed = 0


def ok(cond, what):
    global failed
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def put(base, rel, text):
    p = os.path.join(base, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)


def git(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, env=GIT_ENV, capture_output=True, text=True, check=True).stdout


os.environ.update(GIT_ENV)  # git на hgfs: safe.directory для вызовов инструментов
saved_argv = sys.argv
sys.argv = [sys.argv[0]]
import check_api  # noqa: E402
import extract_fixture  # noqa: E402
import profile_coverage  # noqa: E402
sys.argv = saved_argv

CLEAN_JS = "const x = 1;\nfunction f() { return x; }\n"
DIRTY_JS = "const servers = [{ id: 1 }];\n"
SPLIT_HTML = '<!DOCTYPE html><html><head></head><body><script src="js/a.js"></script></body></html>\n'
WHOLE_HTML = '<!DOCTYPE html><html><head></head><body><script>%s</script></body></html>\n'


def run_prototype(files):
    """Итог check_prototype на странице из files (путь → текст): (число отказов, вывод)."""
    base = tempfile.mkdtemp(prefix="check_page_tools_", dir=os.environ.get("CONSOLEM_TMP") or None)
    old_root, old_proto = check_api.ROOT, check_api.PROTOTYPE
    try:
        for rel, text in files.items():
            put(base, rel, text)
        check_api.ROOT, check_api.PROTOTYPE = base, "index.html"
        rep = check_api.Report()
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            check_api.check_prototype(rep)
        return rep.failed, buf.getvalue()
    finally:
        check_api.ROOT, check_api.PROTOTYPE = old_root, old_proto
        shutil.rmtree(base, ignore_errors=True)


# 1. check_prototype
n, out = run_prototype({"index.html": WHOLE_HTML % CLEAN_JS})
ok(n == 0, "цельная чистая страница: проходит")
n, out = run_prototype({"index.html": WHOLE_HTML % DIRTY_JS})
ok(n == 1 and "серверы" in out, "цельная страница с константой-данными: отказ")
n, out = run_prototype({"index.html": SPLIT_HTML, "js/a.js": CLEAN_JS})
ok(n == 0, "разрезанная чистая страница: проходит")
n, out = run_prototype({"index.html": SPLIT_HTML, "js/a.js": DIRTY_JS})
ok(n == 1 and "серверы" in out, "разрезанная страница: константа в js/a.js найдена (раньше — тихий проход)")
n, out = run_prototype({"index.html": SPLIT_HTML, "js/a.js": "ConsolemServer.create(1);\nConsolemServer.create(2);\n"})
ok(n == 1 and "create" in out, "разрезанная страница: два ConsolemServer.create в js/ — отказ")
n, out = run_prototype({"index.html": SPLIT_HTML, "js/a.js": "server.handle(1);\n"})
ok(n == 1 and "handle" in out, "разрезанная страница: server.handle в js/ — отказ")
n, out = run_prototype({"index.html": SPLIT_HTML})
ok(n == 1 and "js/a.js" in out, "тег на несуществующий файл — отказ с именем файла, не падение")
n, out = run_prototype({})
ok(n == 1 and "нет" in out, "страницы нет — отказ, как раньше")

# 2. page_source: страница из истории со своими файлами
repo = tempfile.mkdtemp(prefix="check_page_tools_git_", dir=os.environ.get("CONSOLEM_TMP") or None)
old_root = extract_fixture.ROOT
try:
    git(repo, "init", "-q")
    put(repo, "index.html", SPLIT_HTML)
    put(repo, "js/a.js", "OLD\n")
    put(repo, "docs/big.md", "x\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "old")
    git(repo, "tag", "old")
    put(repo, "js/a.js", "NEW\n")  # рабочая копия ушла вперёд
    extract_fixture.ROOT = repo
    with extract_fixture.page_source("old:index.html") as (text, base):
        ok(text == SPLIT_HTML, "page_source(КОММИТ:ФАЙЛ): текст страницы из коммита")
        ok(base != repo and os.path.realpath(base) != os.path.realpath(repo), "page_source(КОММИТ:ФАЙЛ): база — не рабочая копия")
        with open(os.path.join(base, "js", "a.js"), encoding="utf-8") as f:
            ok(f.read() == "OLD\n", "page_source(КОММИТ:ФАЙЛ): js/a.js из коммита, не из рабочей копии")
        ok(not os.path.exists(os.path.join(base, "docs")), "page_source(КОММИТ:ФАЙЛ): разворачивается только код страницы")
        kept = base
    ok(not os.path.exists(kept), "page_source(КОММИТ:ФАЙЛ): временный каталог убран на выходе")
    with extract_fixture.page_source("index.html") as (text, base):
        ok(text == SPLIT_HTML and base == repo, "page_source(ФАЙЛ): рабочая копия, база — корень")
    with extract_fixture.page_source("old:index.html") as (_, base):
        html = extract_fixture.with_base(SPLIT_HTML, base)
        ok('<base href="file://%s/">' % base in html, "with_base: <base> указывает на каталог страницы")
finally:
    extract_fixture.ROOT = old_root
    shutil.rmtree(repo, ignore_errors=True)

# настоящий коммит репозитория: страница и api/ на месте
extract_fixture.ROOT = ROOT
try:
    commit = git(ROOT, "log", "-1", "--format=%H", "--", "index.html").strip()
    with extract_fixture.page_source(commit + ":index.html") as (text, base):
        ok(os.path.isfile(os.path.join(base, "api", "server.js")) or os.path.isdir(os.path.join(base, "api")),
           "настоящий коммит: рядом со страницей её api/")
finally:
    extract_fixture.ROOT = old_root

# 3. profile_coverage.page_check: функции страницы — в файлах набора (js/…), а не в HTML
def page_check(files):
    """Причина отказа page_check на странице из files или None. Chrome не запускается: page_check только ищет его в PATH."""
    base = tempfile.mkdtemp(prefix="check_page_tools_pcov_", dir=os.environ.get("CONSOLEM_TMP") or None)
    old_root, old_page = profile_coverage.ROOT, profile_coverage.check_ui.PAGE
    try:
        for rel, text in files.items():
            put(base, rel, text)
        profile_coverage.ROOT, profile_coverage.check_ui.PAGE = base, "index.html"
        try:
            profile_coverage.page_check()
            return None
        except profile_coverage.Stop as e:
            return str(e)
    finally:
        profile_coverage.ROOT, profile_coverage.check_ui.PAGE = old_root, old_page
        shutil.rmtree(base, ignore_errors=True)


NEEDS_JS = "".join("function %s(){}\n" % n for n in profile_coverage.NEEDS)
why = page_check({"index.html": SPLIT_HTML, "js/a.js": NEEDS_JS})
ok(why is None or "screenFor" not in why, "profile_coverage: функции экрана в js/a.js разрезанной страницы найдены (%s)" % why)
why = page_check({"index.html": WHOLE_HTML % NEEDS_JS})
ok(why is None or "screenFor" not in why, "profile_coverage: цельная страница с функциями — как раньше (%s)" % why)
why = page_check({"index.html": SPLIT_HTML, "js/a.js": CLEAN_JS})
ok(why is not None and "screenFor" in why, "profile_coverage: функций нет и в js/ — отказ с именами (%s)" % why)
why = page_check({"index.html": SPLIT_HTML})
ok(why is not None and "js/a.js" in why, "profile_coverage: тег на несуществующий файл — отказ с именем файла (%s)" % why)

print("RESULT " + ("fail" if failed else "pass"))
sys.exit(1 if failed else 0)
