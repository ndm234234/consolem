#!/usr/bin/env python3
"""Проверка tools/proto.py — прототип нового вида: страница index_NN_<тема>.html и каталог proto-NN/
с копиями только меняемых файлов набора; sync; promote-diff по файлам; expected_tags для check_set; import map
прототипа на ES-модулях в Chrome (подмена файла и обратная подмена у соседей копии).

Синтетический набор и копия репозитория (git worktree) во временном каталоге с разрезанным
index.html: рабочий каталог не меняется.

Запуск из корня репозитория, после правки proto.py:
  python3 tools/check_proto.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
TMP = os.environ.get("CONSOLEM_TMP") or None
GIT_ENV = dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0="*",
               GIT_AUTHOR_NAME="check_proto", GIT_AUTHOR_EMAIL="check_proto@localhost",
               GIT_COMMITTER_NAME="check_proto", GIT_COMMITTER_EMAIL="check_proto@localhost")
failed = 0


def ok(cond, what):
    global failed
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


try:
    import proto  # noqa: E402
    import testcopy  # noqa: E402
except ImportError as e:
    print("FAIL tools/proto.py не импортируется: %s" % e)
    sys.exit(1)


def put(d, rel, text):
    p = os.path.join(d, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def get(d, rel):
    with open(os.path.join(d, rel), encoding="utf-8", newline="") as f:
        return f.read()


def tmpdir():
    if TMP:
        os.makedirs(TMP, exist_ok=True)
    return tempfile.TemporaryDirectory(prefix="check-proto-", dir=TMP)


def tool(root, name, *args):
    """Инструмент копии root (tools/name) с рабочим каталогом root: (код, вывод)."""
    r = subprocess.run([sys.executable, os.path.join(root, "tools", name), *args], capture_output=True, text=True,
                       cwd=root, timeout=600, env=GIT_ENV)
    return r.returncode, r.stdout + r.stderr


def git(root, *args):
    r = subprocess.run(["git", "-C", root, *args], capture_output=True, text=True, env=GIT_ENV, timeout=300)
    return r.returncode, r.stdout + r.stderr


# ── GIT_ENV: safe.directory добавляется к ключам GIT_CONFIG_* пользователя, а не затирает их ──
env = proto.git_env({"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "user.name", "GIT_CONFIG_VALUE_0": "Пользователь"})
ok(env.get("GIT_CONFIG_COUNT") == "2" and env.get("GIT_CONFIG_KEY_0") == "user.name" and env.get("GIT_CONFIG_VALUE_0") == "Пользователь"
   and env.get("GIT_CONFIG_KEY_1") == "safe.directory" and env.get("GIT_CONFIG_VALUE_1") == "*",
   "git_env: ключ пользователя сохранён, safe.directory добавлен вторым (%s)" % {k: v for k, v in env.items() if k.startswith("GIT_CONFIG")})
env = proto.git_env({})
ok(env.get("GIT_CONFIG_COUNT") == "1" and env.get("GIT_CONFIG_KEY_0") == "safe.directory", "git_env: без ключей пользователя — один safe.directory")

# ── expected_tags: теги index.html с заменой на proto-NN/… (перенесено из check_set) ──
HTML = ('<!DOCTYPE html>\n<html><head>\n<link rel="stylesheet" href="css/app.css?v=11111111">\n</head><body>\n'
        '<script src="api/x.js"></script>\n<script src="js/a.js?v=22222222"></script>\n'
        '<script src="js/b.js?v=33333333"></script>\n</body></html>\n')
PROTO = HTML.replace("js/a.js", "proto-5/js/a.js")
exp = proto.expected_tags(PROTO, HTML)
ok(exp == [("css", "css/app.css"), ("js", "proto-5/js/a.js"), ("js", "js/b.js")],
   "expected_tags: замена только у файла, который есть в прототипе (%s)" % exp)
import check_set  # noqa: E402
ok(not hasattr(check_set, "expected_proto_tags") and check_set.proto.expected_tags is proto.expected_tags,
   "check_set берёт expected_tags из proto.py, своей копии нет")

# ── синтетический набор: new, отказы, sync ──
with tmpdir() as d:
    shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(d, "tools"))
    put(d, "index.html", HTML)
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "js/a.js", "function f(){}\n")
    put(d, "js/b.js", "function g(){}\n")
    put(d, "api/x.js", "var x = 1;\n")
    c, out = tool(d, "proto.py", "new", "7", "first", "js/a.js")
    page = get(d, "index_07_first.html") if os.path.isfile(os.path.join(d, "index_07_first.html")) else ""
    ok(c == 0 and page, "new 7 first js/a.js: страница index_07_first.html (%s)" % out.strip())
    ok('src="proto-7/js/a.js"' in page and 'src="js/b.js"' in page and 'href="css/app.css"' in page and "?v=" not in page,
       "страница прототипа: тег js/a.js → proto-7/js/a.js, остальные общие, меток нет")
    ok(os.path.isfile(os.path.join(d, "proto-7/js/a.js")) and not os.path.exists(os.path.join(d, "proto-7/js/b.js")),
       "proto-7/: скопирован только js/a.js")
    ok(get(d, "proto-7/js/a.js") == get(d, "js/a.js"), "копия файла — те же байты")
    c, out = tool(d, "proto.py", "new", "7", "again")
    ok(c == 1 and "index_07_first.html" in out, "номер 7 занят: отказ, код 1 (%s)" % out.strip())
    c, out = tool(d, "proto.py", "new", "8", "bad", "js/nope.js")
    ok(c == 1 and "js/nope.js" in out and not os.path.exists(os.path.join(d, "index_08_bad.html")),
       "файл не из набора index.html: отказ, страница не создана (%s)" % out.strip())
    c, out = tool(d, "proto.py", "new", "9", "Тема")
    ok(c == 1 and not os.path.exists(os.path.join(d, "index_09_Тема.html")), "тема не латиницей: отказ (%s)" % out.strip())
    c, out = tool(d, "proto.py", "new", "10", "whole")
    page = get(d, "index_10_whole.html") if os.path.isfile(os.path.join(d, "index_10_whole.html")) else ""
    ok(c == 0 and all(os.path.isfile(os.path.join(d, "proto-10", p)) for p in ("css/app.css", "js/a.js", "js/b.js"))
       and 'href="proto-10/css/app.css"' in page and 'src="proto-10/js/b.js"' in page and 'src="api/x.js"' in page,
       "new без файлов: копия набора целиком, api/ общий (%s)" % out.strip())
    # sync: в index.html новый тег
    put(d, "js/c.js", "function h(){}\n")
    put(d, "index.html", HTML.replace('<script src="js/b.js?v=33333333"></script>\n',
                                      '<script src="js/b.js?v=33333333"></script>\n<script src="js/c.js?v=44444444"></script>\n'))
    c, out = tool(d, "proto.py", "sync", "7")
    page = get(d, "index_07_first.html")
    ok(c == 0 and 'src="js/c.js"' in page and page.index('src="js/b.js"') < page.index('src="js/c.js"') and "?v=" not in page,
       "sync 7: тег js/c.js добавлен после js/b.js, без метки (%s)" % out.strip())
    c, out = tool(d, "proto.py", "sync", "7")
    ok(c == 0 and get(d, "index_07_first.html") == page, "повторный sync ничего не меняет")
    put(d, "index.html", HTML.replace('<script src="js/b.js?v=33333333"></script>\n', ""))
    c, out = tool(d, "proto.py", "sync", "7")
    page = get(d, "index_07_first.html")
    ok(c == 0 and 'src="js/b.js"' not in page and 'src="js/c.js"' not in page and 'src="proto-7/js/a.js"' in page,
       "sync 7: теги, которых больше нет в index.html, убраны; файл прототипа на месте (%s)" % out.strip())
    c, out = tool(d, "proto.py", "sync", "77")
    ok(c == 1 and "77" in out, "sync несуществующего прототипа: отказ (%s)" % out.strip())

# ── номер: index_NN*.html и protos.html, включая удалённые ──
with tmpdir() as d:
    shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(d, "tools"))
    put(d, "index.html", HTML)
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "js/a.js", "function f(){}\n")
    put(d, "js/b.js", "function g(){}\n")
    put(d, "index_05_old.html", "<!DOCTYPE html><html><body><script>var q;</script></body></html>\n")
    put(d, "protos.html", "<table><tbody>\n<tr><td>20</td><td>index_20_gone.html (удалён)</td><td>x</td></tr>\n"
                          "<tr><td>5</td><td><a href=\"index_05_old.html\">index_05_old.html</a></td></tr>\n</tbody></table>\n")
    ok(proto.used_numbers(d) == {5, 20} and proto.next_number(d) == 21, "used_numbers: страницы и protos.html с удалёнными (%s)" % proto.used_numbers(d))
    c, out = tool(d, "proto.py", "new", "20", "again")
    ok(c == 1 and "следующий свободный: 21" in out and not os.path.exists(os.path.join(d, "index_20_again.html")),
       "new с номером удалённого прототипа: отказ, подсказка «следующий свободный: 21» (%s)" % out.strip())
    c, out = tool(d, "proto.py", "new", "12", "gap")
    ok(c == 1 and "следующий свободный: 21" in out, "new с номером меньше взятых: отказ (%s)" % out.strip())
    c, out = tool(d, "proto.py", "new", "auto", "js/a.js")
    ok(c == 0 and os.path.isfile(os.path.join(d, "index_21_auto.html")) and os.path.isfile(os.path.join(d, "proto-21/js/a.js")),
       "new без номера: следующий свободный 21 (%s)" % out.strip())

# ── свой файл без пары и чужой каталог: sync не сводит, check_set не советует sync ──
with tmpdir() as d:
    shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(d, "tools"))
    put(d, "index.html", HTML)
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "js/a.js", "const A = 1;\n")
    put(d, "js/b.js", "function g(){}\n")
    tool(d, "stamp.py", "index.html")
    c, out = tool(d, "proto.py", "new", "7", "ren", "js/a.js")
    # в index.html js/a.js переименован в js/a2.js
    os.rename(os.path.join(d, "js/a.js"), os.path.join(d, "js/a2.js"))
    put(d, "index.html", get(d, "index.html").replace("js/a.js", "js/a2.js"))
    tool(d, "stamp.py", "index.html")
    before = get(d, "index_07_ren.html")
    c, out = tool(d, "proto.py", "sync", "7")
    ok(c == 1 and "proto-7/js/a.js" in out and "js/a.js" in out and get(d, "index_07_ren.html") == before,
       "переименование в index.html: sync код 1, называет proto-7/js/a.js, страница не изменена (%s)" % out.strip())
    c, out = tool(d, "check_set.py", "index_07_ren.html")
    ok(c == 1 and "proto-7/js/a.js" in out and "python3 tools/proto.py sync" not in out and "руками" in out,
       "check_set: лишний тег proto-7/js/a.js без пары — отказ без совета sync (%s)" % out.strip())
    # чужой каталог: тег proto-3/js/b.js на странице прототипа 7
    put(d, "index.html", HTML.replace("js/a.js", "js/a2.js"))
    tool(d, "stamp.py", "index.html")
    put(d, "proto-3/js/b.js", "function g(){}\n")
    put(d, "index_07_ren.html", HTML.replace("js/a.js", "js/a2.js").replace("js/b.js", "proto-3/js/b.js"))
    exp = proto.expected_tags(get(d, "index_07_ren.html"), get(d, "index.html"), 7)
    ok(("js", "js/b.js") in exp and ("js", "proto-3/js/b.js") not in exp, "expected_tags с номером 7: proto-3/… не замена (%s)" % exp)
    c, out = tool(d, "check_set.py", "index_07_ren.html")
    ok(c == 1 and "proto-3/js/b.js" in out and "другого прототипа" in out and "python3 tools/proto.py sync" not in out,
       "check_set: тег proto-3/ на странице 7 — отказ «каталог другого прототипа» (%s)" % out.strip())
    c, out = tool(d, "proto.py", "sync", "7")
    ok(c == 1 and "другого прототипа" in out, "sync 7 с тегом proto-3/: отказ (%s)" % out.strip())

# ── новый модуль прототипа: тег data-new ──
with tmpdir() as d:
    shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(d, "tools"))
    put(d, "index.html", HTML)
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "js/a.js", "const A = 1;\n")
    put(d, "js/b.js", "function g(){}\n")
    tool(d, "stamp.py", "index.html")
    git(d, "init", "-q")
    c, out = tool(d, "proto.py", "new", "7", "nov", "js/a.js")
    git(d, "add", "-A")
    git(d, "commit", "-qm", "копия")
    base = git(d, "rev-parse", "HEAD")[1].strip()
    put(d, "proto-7/js/n.js", "function nNew(){}\n")
    page = get(d, "index_07_nov.html")
    ln = next(x for x in page.split("\n") if "proto-7/js/a.js" in x and "<script" in x)
    plain = ln.replace("proto-7/js/a.js", "proto-7/js/n.js")
    put(d, "index_07_nov.html", page.replace(ln, ln + "\n" + plain))
    c, out = tool(d, "proto.py", "sync", "7")
    ok(c == 1 and "proto-7/js/n.js" in out, "новый модуль без data-new: sync — отказ (%s)" % out.strip())
    put(d, "index_07_nov.html", page.replace(ln, ln + "\n" + plain.replace("></script>", " data-new></script>")))
    exp = [p for _, p in proto.expected_tags(get(d, "index_07_nov.html"), get(d, "index.html"), 7)]
    ok("proto-7/js/n.js" in exp and exp.index("proto-7/js/n.js") == exp.index("proto-7/js/a.js") + 1,
       "новый модуль с data-new: стоит после соседа сверху (%s)" % exp)
    c, out = tool(d, "proto.py", "sync", "7")
    ok(c == 0 and "data-new" in get(d, "index_07_nov.html"), "новый модуль с data-new: sync проходит (%s)" % out.strip())
    c, out = tool(d, "check_set.py", "index_07_nov.html")
    ok("лишний тег" not in out and "не совпадают" not in out, "check_set: тег data-new — не лишний (%s)" % out.strip()[:300])
    git(d, "add", "-A")
    git(d, "commit", "-qm", "новый модуль")
    c, out = tool(d, "proto.py", "promote-diff", "7", base)
    ok(c == 0 and "b/js/n.js" in out and "new file mode" in out and "nNew" in out,
       "promote-diff: новый модуль — патч создания js/n.js (%s)" % out.strip()[:300])
    # в основном появился js/n.js: отметка больше не действует, proto-7/js/n.js — обычная копия
    put(d, "index.html", get(d, "index.html").replace("</body>", '<script src="js/n.js"></script>\n</body>'))
    ok(proto.new_files(get(d, "index_07_nov.html"), get(d, "index.html"), 7) == [], "файл появился в index.html — уже не новый")

# ── копия репозитория с разрезанным index.html: new, check_set, sync, promote-diff ──
with tmpdir() as d:
    # копия с набором index.html: цельный режется, разрезанный берётся как есть (tools/testcopy.py)
    root = testcopy.repo_copy(os.path.join(d, "wt"))
    ok(root is not None, "копия репозитория (git worktree) с набором index.html")
    try:
        if root:
            tool(root, "stamp.py", "index.html")
            c, out = git(root, "add", "-A")
            c, out = git(root, "commit", "-q", "--allow-empty", "-m", "разрез")
            ok(c == 0, "коммит разреза в копии (%s)" % out.strip()[-200:])

            c, out = tool(root, "proto.py", "new", "999", "test", "js/journal.js")
            ok(c == 0 and os.path.isfile(os.path.join(root, "index_999_test.html"))
               and os.path.isfile(os.path.join(root, "proto-999/js/journal.js")),
               "new 999 test js/journal.js: страница и proto-999/js/journal.js (%s)" % out.strip())
            c, out = tool(root, "check_set.py", "index_999_test.html")
            ok(c == 0, "check_set на прототипе: код 0 (%s)" % out.strip()[-400:])
            c, out = git(root, "add", "-A")
            c, out = git(root, "commit", "-q", "-m", "Прототип 999: копия index.html")
            _, base = git(root, "rev-parse", "HEAD")
            base = base.strip()

            # новый тег в index.html → прототип отстал → sync
            main = get(root, "index.html")
            last = [ln for ln in main.split("\n") if '<script ' in ln and 'src="js/' in ln][-1]
            mt = 'type="module" ' if 'type="module"' in last else ""
            put(root, "js/zz-new.js", "function zzNewForProtoSync(){}\n")
            put(root, "index.html", main.replace(last + "\n", last + "\n" + last.split("<")[0] + '<script %ssrc="js/zz-new.js"></script>\n' % mt, 1))
            tool(root, "stamp.py", "index.html")
            c, out = tool(root, "check_set.py", "index_999_test.html")
            ok(c == 1 and "js/zz-new.js" in out and "proto.py sync 999" in out,
               "index.html получил тег, прототип нет: check_set код 1 и подсказка sync (%s)" % out.strip()[-300:])
            c, out = tool(root, "proto.py", "sync", "999")
            ok(c == 0, "sync 999 (%s)" % out.strip())
            c, out = tool(root, "check_set.py", "index_999_test.html")
            ok(c == 0, "после sync check_set код 0 (%s)" % out.strip()[-400:])
            put(root, "index.html", main)
            os.remove(os.path.join(root, "js/zz-new.js"))
            tool(root, "proto.py", "sync", "999")

            # правка файла прототипа → promote-diff → патч на js/journal.js
            j = get(root, "proto-999/js/journal.js")
            put(root, "proto-999/js/journal.js", j + "// правка прототипа 999\n")
            c, out = tool(root, "proto.py", "promote-diff", "999", base)
            ok(c == 0 and "a/js/journal.js" in out and "b/js/journal.js" in out and "proto-999" not in out
               and "+// правка прототипа 999" in out,
               "promote-diff 999: патч на js/journal.js без приставки proto-999/ (%s)" % out.strip()[:300])
            patch = os.path.join(d, "p.diff")
            put(d, "p.diff", out)
            c, out2 = git(root, "apply", "--check", patch)
            ok(c == 0, "git apply --check проходит (%s)" % out2.strip())
            c, out2 = git(root, "apply", "--3way", "--check", patch)
            ok(c == 0, "git apply --3way --check проходит (%s)" % out2.strip())

            # файл взят в proto-999/ после коммита копии: его база — коммит, где он появился, а не БАЗА
            page = get(root, "index_999_test.html")
            ok('src="js/start.js"' in page, "у страницы 999 есть тег js/start.js")
            put(root, "index_999_test.html", page.replace('src="js/start.js"', 'src="proto-999/js/start.js"'))
            os.makedirs(os.path.join(root, "proto-999/js"), exist_ok=True)
            shutil.copy(os.path.join(root, "js/start.js"), os.path.join(root, "proto-999/js/start.js"))
            git(root, "add", "index_999_test.html", "proto-999/js/start.js")
            c, out = git(root, "commit", "-q", "-m", "Прототип 999: копия js/start.js")
            ok(c == 0, "коммит копии js/start.js (%s)" % out.strip()[-200:])
            put(root, "proto-999/js/start.js", get(root, "proto-999/js/start.js") + "// правка start 999\n")
            c, out = tool(root, "proto.py", "promote-diff", "999", base)
            ok(c == 0 and "a/js/start.js" in out and "new file mode" not in out and "+// правка start 999" in out
               and "+// правка прототипа 999" in out,
               "promote-diff: файл, добавленный после копии, — правка от его коммита копии, не создание (%s)"
               % out.strip()[:400])
            put(d, "p2.diff", out)
            c, out2 = git(root, "apply", "--3way", "--check", os.path.join(d, "p2.diff"))
            ok(c == 0 and "conflict" not in out2, "git apply --3way --check: патч с добавленным файлом ложится без конфликта (%s)" % out2.strip())

            # неотслеживаемый файл в proto-999/ — отказ со списком
            put(root, "proto-999/js/zz-untracked.js", "function zzUntracked(){}\n")
            c, out = tool(root, "proto.py", "promote-diff", "999", base)
            ok(c == 1 and "proto-999/js/zz-untracked.js" in out and "git add" in out,
               "promote-diff: неотслеживаемый файл в proto-999/ — отказ со списком (%s)" % out.strip()[-300:])
            os.remove(os.path.join(root, "proto-999/js/zz-untracked.js"))

            # копию убрали (прототип вернулся к общему файлу) — не патч удаления общего js/journal.js
            os.remove(os.path.join(root, "proto-999/js/journal.js"))
            c, out = tool(root, "proto.py", "promote-diff", "999", base)
            ok(c == 0 and "deleted file" not in out and "/dev/null" not in out and "js/journal.js" in out
               and "+// правка start 999" in out,
               "promote-diff: удалённая копия — предупреждение, без патча удаления (%s)" % out.strip()[-400:])
            c, out = tool(root, "proto.py", "promote-diff", "999", "нет-такого-коммита")
            ok(c == 1 and "Ошибка" in out, "promote-diff от неизвестного коммита: отказ (%s)" % out.strip()[-200:])
    finally:
        if root:
            testcopy.drop_copy(root)


# ── import map прототипа на ES-модулях в Chrome (docs/esm-plan.md, шаг 5) ──
# Набор из модулей: a импортирует b, b импортирует c, карточка k импортирует ядро. Прототип копирует b и k: общий a
# должен получить копию b, копия b — общий c, копия k — общий a; каждый модуль выполняется один раз, по file://.
import json as _json  # noqa: E402
import re as _re  # noqa: E402

MOD = {
    "js/a.js": 'import { b } from "./b.js";\nexport const a = "a+" + b;\n',
    "js/b.js": 'import { c } from "./c.js";\nexport const b = "b-общий+" + c;\n',
    "js/c.js": 'export const c = "c";\n',
    "cards/k.js": 'import { a } from "../js/a.js";\nexport const k = "k-общий+" + a;\n',
}
PROBE = ('const R = (globalThis.R ||= {}); const u = import.meta.url.replace(/^.*?(proto-\\d+\\/)?((?:js|cards)\\/[^?]*).*$/, "$1$2");\n'
         'R[u] = (R[u] || 0) + 1;\n')
MOD_HTML = ('<!DOCTYPE html>\n<html><head><title>m</title></head><body>\n<pre id="out"></pre>\n'
            '<script type="module" src="js/c.js"></script>\n<script type="module" src="js/b.js"></script>\n'
            '<script type="module" src="js/a.js"></script>\n<script type="module" src="cards/k.js"></script>\n'
            '<script type="module" src="js/zz-out.js"></script>\n</body></html>\n')
OUT_JS = ('import { a } from "./a.js";\nimport { k } from "../cards/k.js";\n'
          'document.getElementById("out").textContent = JSON.stringify({ a, k, runs: globalThis.R });\n')
chrome = shutil.which("google-chrome") or shutil.which("chromium")
if not chrome:
    print("пропуск: нет Chrome — import map прототипа на модулях не проверена")
else:
    with tmpdir() as d:
        put(d, "index.html", MOD_HTML)
        put(d, "protos.html", "<table></table>\n")
        for rel, text in MOD.items():
            put(d, rel, PROBE + text)
        put(d, "js/zz-out.js", OUT_JS)
        c = proto.main(["new", "7", "moduli", "js/b.js", "cards/k.js"], root=d)
        ok(c == 0 and os.path.isfile(os.path.join(d, "index_07_moduli.html")), "модули: proto.py new 7 — страница и proto-7/")
        put(d, "proto-7/js/b.js", get(d, "proto-7/js/b.js").replace("b-общий", "b-прототип"))
        put(d, "proto-7/cards/k.js", get(d, "proto-7/cards/k.js").replace("k-общий", "k-прототип"))

        def page(name):
            r = subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
                                "--allow-file-access-from-files", "--user-data-dir=%s/profile-%s" % (d, name),
                                "--virtual-time-budget=5000", "--dump-dom", "file://" + os.path.join(d, name)],
                               capture_output=True, text=True, timeout=120)
            m = _re.search(r'<pre id="out">(.*?)</pre>', r.stdout, _re.S)
            try:
                return _json.loads(m.group(1).replace("&quot;", '"')) if m and m.group(1) else None
            except ValueError:
                return None
        got = page("index_07_moduli.html")
        ok(got and got["a"] == "a+b-прототип+c" and got["k"] == "k-прототип+a+b-прототип+c",
           "модули: общий js/a.js получил копию proto-7/js/b.js, копия b — общий c, копия карточки — общий a (%s)" % got)
        ok(got and all(v == 1 for v in got["runs"].values()) and "proto-7/js/b.js" in got["runs"] and "js/b.js" not in got["runs"]
           and "proto-7/js/c.js" not in got["runs"] and "proto-7/js/a.js" not in got["runs"],
           "модули: каждый файл выполнен один раз, общий b не выполнялся, соседи копии — общие (%s)" % (got and got["runs"]))
        main = page("index.html")
        ok(main and main["a"] == "a+b-общий+c" and all(v == 1 for v in main["runs"].values()),
           "модули: index.html без map — общие файлы, каждый один раз (%s)" % main)
        # без map прототипа тег копии не перехватит import из общего файла: два b, общий a видит общий b
        html = get(d, "index_07_moduli.html")
        put(d, "index_07_bez-map.html", _re.sub(r'<script type="importmap">.*?</script>\n', "", html, flags=_re.S))
        bare = page("index_07_bez-map.html")
        ok(bare and bare["a"] == "a+b-общий+c", "модули: без map прототипа общий a берёт общий b — подмена не действует (%s)"
           % (bare and bare["a"]))

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
