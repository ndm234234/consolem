#!/usr/bin/env python3
"""Копии страницы и репозитория для самотестов инструментов — в обеих раскладках index.html.

index.html ветки бывает цельным (один встроенный <script>) и разрезанным (index.html + css/ + js/ +
cards/, с метками ?v=). Самотесты должны проходить в обеих, поэтому копию набора и цельный текст они
берут отсюда, а не режут index.html сами:

  whole_text(root)       — цельный текст index.html: сам файл или склейка split.py --join (без меток)
  whole_page(d, root)    — путь к цельной странице: index.html корня или склейка в d/index.html
  set_files(root)        — набор {путь: текст}: файлы разрезанного index.html как есть (метки сняты)
                           или разрез цельного по tools/split_map.json
  write_set(d, root)     — набор в каталог d (прежние js/*.js, которых нет в наборе, убираются)
  repo_copy(d, root)     — копия репозитория (git worktree add --detach … HEAD) с инструментами tools/
                           из рабочего каталога и набором; None, если копию сделать не вышло
  drop_copy(d, root)     — убрать копию (git worktree remove --force)
  tmpdir(prefix)         — временный каталог в CONSOLEM_TMP, если задана, иначе системный

  python3 tools/testcopy.py    — какая раскладка у index.html и сколько файлов в наборе
"""
import os
import shutil
import subprocess
import sys
import tempfile

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
sys.path.insert(0, TOOLS)
import outline  # noqa: E402
import page_set  # noqa: E402
import split  # noqa: E402

def _git_env():
    """Окружение git с safe.directory=* (hgfs): ключ добавляется к уже заданным GIT_CONFIG_*."""
    env = dict(os.environ)
    n = int(env.get("GIT_CONFIG_COUNT") or 0)
    env["GIT_CONFIG_COUNT"] = str(n + 1)
    env["GIT_CONFIG_KEY_%d" % n] = "safe.directory"
    env["GIT_CONFIG_VALUE_%d" % n] = "*"
    return env


GIT_ENV = _git_env()


def tmpdir(prefix="consolem-"):
    base = os.environ.get("CONSOLEM_TMP") or None
    if base:
        os.makedirs(base, exist_ok=True)
    return tempfile.TemporaryDirectory(prefix=prefix, dir=base)


def index(root=ROOT):
    return os.path.join(root, "index.html")


def is_split(root=ROOT):
    return page_set.is_split(index(root))


def _map():
    return split.load_map(split.DEFAULT_MAP)


def whole_text(root=ROOT):
    """Цельный текст index.html. Разрезанный склеивается (split.join_files), метки ?v= склейка не хранит."""
    if not is_split(root):
        with open(index(root), encoding="utf-8", newline="") as f:
            return f.read()
    return split.join_files(split.read_set(root), _map())


def whole_page(d, root=ROOT):
    """Путь к цельной странице: index.html корня, если он цельный, иначе склейка в d/index.html."""
    if not is_split(root):
        return index(root)
    p = os.path.join(d, "index.html")
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(whole_text(root))
    return p


def set_files(root=ROOT):
    """Набор index.html без меток ?v=: {путь: текст}. Цельный index.html режется по карте."""
    if not is_split(root):
        return split.split_page(outline.load(index(root)), _map())
    files = split.read_set(root)
    files["index.html"] = split.bare_stamps(files["index.html"])
    for _, rel in page_set.code_tags(files["index.html"]):
        if rel not in files:
            with open(os.path.join(root, rel), encoding="utf-8", newline="") as f:
                files[rel] = f.read()
    return files


def write_set(d, root=ROOT):
    files = set_files(root)
    split._write(d, files)
    return files


def repo_copy(d, root=ROOT):
    """Копия репозитория в каталоге d (git worktree на HEAD): tools/*.py и *.json — из рабочего каталога
    (проверяется то, что лежит сейчас), index.html — набором (write_set, без меток). None — не вышло."""
    r = subprocess.run(["git", "-C", root, "worktree", "add", "--detach", d, "HEAD"], capture_output=True,
                       text=True, env=GIT_ENV, timeout=300)
    if r.returncode:
        print("     worktree: " + r.stderr.strip())
        return None
    for f in os.listdir(os.path.join(root, "tools")):
        if f.endswith((".py", ".json")):
            shutil.copy(os.path.join(root, "tools", f), os.path.join(d, "tools", f))
    try:
        write_set(d, root)
    except (split.SplitError, page_set.PageSetError, OSError) as e:
        print("     набор: %s" % e)
        drop_copy(d, root)
        return None
    return d


def drop_copy(d, root=ROOT):
    subprocess.run(["git", "-C", root, "worktree", "remove", "--force", d], capture_output=True,
                   env=GIT_ENV, timeout=300)


if __name__ == "__main__":
    if any(a in ("-h", "--help") for a in sys.argv[1:]):
        print(__doc__)
        sys.exit(0)
    print("index.html: %s" % ("разрезан" if is_split() else "цельный"))
    print("набор: %d файлов" % len(set_files()))
