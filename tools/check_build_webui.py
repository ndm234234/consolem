#!/usr/bin/env python3
"""Проверка сборки для w2c (tools/build_webui.py) без браузера: цельная и разрезанная страница.

Берёт копию репозитория во временном каталоге, строит из цельного index.html и из его разреза
(tools/testcopy.py: index.html ветки — цельный или разрезанный): в собранной странице нет тегов js/ и css/, app.js разрезанной равен склейке js/*.js
по порядку тегов (после шапки сборки), app.css обеих совпадает (кроме перевода строки между файлами css).

Страница ES-модулей (после шага 6 плана, docs/esm-plan.md): копия разрезанной страницы, где теги js/ и cards/ заменены
синтетическим набором модулей (tools/esm_synth.py), — сборка кладёт файлы как есть, метка сборки — на тегах и в каждом
относительном import, import map нет; собранное под CSP консоли (tools/serve_api.mjs --webui) в Chrome: каждый модуль
выполнен один раз, нарушений политики нет.

Запуск из корня репозитория:
  python3 tools/check_build_webui.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import page_set  # noqa: E402
import testcopy  # noqa: E402

TMP = os.environ.get("CONSOLEM_TMP") or None
failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def run(cwd, *args):
    return subprocess.run([sys.executable] + list(args), cwd=cwd, capture_output=True, text=True)


def rd(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


with tempfile.TemporaryDirectory(prefix="check-build-", dir=TMP) as tmp:
    whole, split = os.path.join(tmp, "whole"), os.path.join(tmp, "split")
    shutil.copytree(ROOT, whole, ignore=shutil.ignore_patterns(".git", "build", "index_*.html", ".superpowers", "node_modules"))
    shutil.copytree(whole, split)
    # обе раскладки при любом index.html ветки: цельный текст (склейка) и набор (tools/testcopy.py)
    try:
        with open(os.path.join(whole, "index.html"), "w", encoding="utf-8", newline="\n") as f:
            f.write(testcopy.whole_text())
        testcopy.write_set(split, as_classic=True)  # раскладка обычных скриптов: склейка в app.js
        r = run(split, "tools/stamp.py", "index.html")
        ok(r.returncode == 0, "цельная страница и набор в копии, метки набора: " + (r.stdout + r.stderr)[-200:])
    except Exception as e:  # noqa: BLE001
        ok(False, "цельная страница и набор в копии: %s" % e)
    for d, name in ((whole, "цельная"), (split, "разрезанная")):
        r = run(d, "tools/build_webui.py", "--out", os.path.join(tmp, "out-" + name))
        ok(r.returncode == 0, "сборка из страницы (%s) прошла: %s" % (name, (r.stdout + r.stderr)[-300:] if r.returncode else ""))
    ow, os_ = os.path.join(tmp, "out-цельная"), os.path.join(tmp, "out-разрезанная")
    if failed == 0:
        page = rd(os.path.join(os_, "index.html"))
        ok(not re.search(r'(?:js|css|cards)/[\w.-]+', page), "в собранной странице нет тегов js/, css/, cards/")
        ok(page.count('<script src="app.js?v=') == 1 and page.count('href="app.css?v=') == 1, "по одному тегу app.js и app.css с меткой ?v=")
        src_map = 'type="importmap"' in rd(os.path.join(split, "index.html"))
        ok(src_map and "importmap" not in page and "importmap" not in rd(os.path.join(ow, "index.html")),
           "import map набора (tools/stamp.py) в собранных страницах нет: под CSP консоли встроенная map заблокирована")
        tags = page_set.code_tags(rd(os.path.join(split, "index.html")))
        concat = "".join(rd(os.path.join(split, p)) for k, p in tags if k == "js")
        ok(len(concat) > 1000 and rd(os.path.join(os_, "app.js")).endswith("\n" + concat), "app.js разрезанной = склейка js/*.js по порядку тегов")
        ok(rd(os.path.join(os_, "app.css")).replace("\n\n", "\n") == rd(os.path.join(ow, "app.css")).replace("\n\n", "\n"), "app.css разрезанной = app.css цельной (кроме пустых строк)")
        ok(rd(os.path.join(ow, "index.html")).replace("\n\n", "\n").count("<script") == page.replace("\n\n", "\n").count("<script"), "число тегов script в страницах одинаково")
        # Сломанная страница: тег js/ на несуществующий файл — сборка отказывает
        with open(os.path.join(split, "index.html"), "a", encoding="utf-8") as f:
            f.write('<script src="js/net-takogo.js"></script>\n')
        r = run(split, "tools/build_webui.py", "--out", os.path.join(tmp, "out-bad"))
        ok(r.returncode != 0, "тег на несуществующий js/ — сборка отказывает")
    # настоящий index.html как есть: у набора ES-модулей — файлы как есть, теги type="module" с меткой сборки
    real = os.path.join(tmp, "real")
    shutil.copytree(ROOT, real, ignore=shutil.ignore_patterns(".git", "build", "index_*.html", ".superpowers", "node_modules"))
    if page_set.module_tags(rd(os.path.join(real, "index.html"))):
        r = run(real, "tools/build_webui.py", "--out", os.path.join(tmp, "out-real"))
        ok(r.returncode == 0, "сборка настоящего index.html (ES-модули) прошла: %s" % (r.stdout + r.stderr)[-300:])
        if r.returncode == 0:
            built = rd(os.path.join(tmp, "out-real", "index.html"))
            names = [x["name"] for x in __import__("json").load(open(os.path.join(tmp, "out-real", "MANIFEST.json"), encoding="utf-8"))]
            ok('<script type="module" src="js/boot.js?v=' in built and "importmap" not in built and "app.js" not in names
               and "js/boot.js" in names and "cards/vms.camera.js" in names,
               "настоящий набор модулей: теги type=\"module\", файлы js/ и cards/ в MANIFEST.json, app.js и import map нет")
            # Профили, которые знает интерфейс, — те же, что в макете; данных набора в файле нет
            known = rd(os.path.join(tmp, "out-real", "known-profiles.js")) if "known-profiles.js" in names else ""
            got = re.search(r"^window\.CONSOLEM_FIXTURES=(.*);$", known, re.M)
            demo = __import__("json").loads(rd(os.path.join(real, "api", "fixtures", "demo.json")))
            absent = re.search(r"^window\.CONSOLEM_PROFILE_ABSENT=.*;$", rd(os.path.join(real, "api", "fixture.js")), re.M)
            ok(got and __import__("json").loads(got.group(1)) == {"demo": {"profiles": demo["profiles"]}} and absent and absent.group(0) in known
               and built.count('<script src="known-profiles.js?v=') == 1 and built.index("known-profiles.js") < built.index("js/boot.js"),
               "known-profiles.js: профили набора demo и метки absent, как в api/fixture.js; других данных набора нет, тег — до модулей")

# ── страница ES-модулей: файлы как есть, метка сборки в import, без import map; под CSP — один экземпляр ──
import json as _json  # noqa: E402
import socket  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
import esm_synth  # noqa: E402

PROBE = ('const R = (globalThis.ESM_RUNS ||= {}); const u = import.meta.url.replace(/^.*\/backend\//, "");\n'
         'R[u] = (R[u] || 0) + 1; document.documentElement.dataset.esmRuns = JSON.stringify(R);\n')
with tempfile.TemporaryDirectory(prefix="check-build-esm-", dir=TMP) as tmp:
    mod = os.path.join(tmp, "mod")
    shutil.copytree(ROOT, mod, ignore=shutil.ignore_patterns(".git", "build", "index_*.html", ".superpowers", "node_modules"))
    syn = os.path.join(tmp, "syn")
    esm_synth.write(syn, True)
    for rel in esm_synth.FILES:
        os.makedirs(os.path.dirname(os.path.join(mod, rel)), exist_ok=True)
        with open(os.path.join(mod, rel), "w", encoding="utf-8") as f:
            f.write(PROBE + rd(os.path.join(syn, rel)))
    page = rd(os.path.join(mod, "index.html"))
    import re as _re  # noqa: E402
    out_lines, put_at = [], None
    for ln in page.split("\n"):
        t = page_set.code_tags(ln)
        if t and t[0][0] == "js":
            if put_at is None:
                put_at = len(out_lines)
            continue
        out_lines.append(ln)
    out_lines[put_at:put_at] = ['<script type="module" src="%s"></script>' % rel for rel in esm_synth.FILES]
    with open(os.path.join(mod, "index.html"), "w", encoding="utf-8") as f:
        f.write("\n".join(out_lines))
    r = run(mod, "tools/stamp.py", "index.html")
    ok(r.returncode == 0, "модули: страница модулей в копии, метки и import map — stamp.py (%s)" % (r.stdout + r.stderr).strip()[-200:])
    ok('"./cards/c1.js": "./cards/c1.js?v=' in rd(os.path.join(mod, "index.html")), "модули: у исходной страницы есть import map")
    outd = os.path.join(tmp, "out")
    r = run(mod, "tools/build_webui.py", "--out", outd, "--without-learn")
    ok(r.returncode == 0, "модули: сборка прошла (%s)" % (r.stdout + r.stderr).strip()[-400:])
    if r.returncode == 0:
        built = rd(os.path.join(outd, "index.html"))
        man = _json.load(open(os.path.join(outd, "MANIFEST.json"), encoding="utf-8"))
        names = [x["name"] for x in man]
        vers = set(_re.findall(r'<script type="module" src="(?:js|cards)/[\w.-]+\?v=([0-9a-f]+)"', built))
        ok("importmap" not in built and "app.js" not in names and len(vers) == 1,
           "модули: в сборке нет import map и app.js, теги модулей — с одной меткой сборки (%s)" % vers)
        ok(all(rel in names for rel in esm_synth.FILES) and not any(n.startswith("css/") for n in names),
           "модули: файлы js/ и cards/ — в сборке под своими путями и в MANIFEST.json; css/ — в app.css")
        v = vers.pop() if vers else "?"
        specs = [s for rel in esm_synth.FILES for s in _re.findall(r'from "([^"]+)"', rd(os.path.join(outd, rel)))]
        ok(specs and all(s.endswith("?v=" + v) for s in specs), "модули: каждый относительный import — с той же меткой (%s)" % specs[:3])
        ok([m for m in _re.findall(r'src="((?:js|cards)/[^"?]+)', built)] == list(esm_synth.FILES), "модули: теги — в порядке страницы")
        # под CSP консоли в Chrome: каждый модуль выполнен один раз, нарушений нет
        chrome = shutil.which("google-chrome") or shutil.which("chromium")
        node = shutil.which("node")
        if chrome and node:
            s = socket.socket()
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
            s.close()
            srv = subprocess.Popen([node, os.path.join(ROOT, "tools", "serve_api.mjs"), str(port), "--webui", outd],
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            log = []
            threading.Thread(target=lambda: [log.append(l) for l in srv.stdout], daemon=True).start()
            time.sleep(1)
            try:
                res = subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
                                      "--user-data-dir=%s/profile" % tmp, "--virtual-time-budget=8000", "--dump-dom",
                                      "http://127.0.0.1:%d/backend/" % port], capture_output=True, text=True, timeout=120)
            finally:
                time.sleep(0.5)
                srv.kill()
            m = _re.search(r'data-esm-runs="([^"]*)"', res.stdout)
            runs = _json.loads(m.group(1).replace("&quot;", '"')) if m else {}
            ok(len(runs) == len(esm_synth.FILES) and all(n == 1 for n in runs.values()) and all("?v=" + v in k for k in runs),
               "модули под CSP консоли: каждый модуль выполнен один раз, по адресу с меткой сборки (%s)" % runs)
            csp = [l.strip() for l in log if l.startswith("CSP-VIOLATION")]
            ok(not csp, "модули под CSP консоли: нарушений политики нет (%s)" % csp[:3])
        else:
            print("пропуск: нет Chrome или Node.js — сборка модулей под CSP не проверена")

print("\nПровалено: %d" % failed if failed else "\nВсе проверки прошли")
sys.exit(1 if failed else 0)
