#!/usr/bin/env python3
"""Проверка tools/check_cards.py на синтетических наборах: по одному набору на каждое правило
независимости карточек (1, 2, 3, 5), список-исключение cards.allow.json, страница без cards/,
слова кода (строки, комментарии, регулярные выражения, свойства «x.имя» и ключи «{имя: …}» — не
ссылки; «${…}» в шаблоне и «...имя» — ссылки) и проброс кода выхода через check_set.py.

Запуск из корня репозитория, после правки check_cards.py:
  python3 tools/check_check_cards.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import check_cards  # noqa: E402
import check_set  # noqa: E402

TMP = os.environ.get("CONSOLEM_TMP") or None
failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def put(d, rel, text):
    p = os.path.join(d, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def html(*paths, body=""):
    tags = "".join('<script src="%s"></script>\n' % p for p in paths)
    return '<!DOCTYPE html>\n<html><head>\n<link rel="stylesheet" href="css/app.css">\n</head><body>\n%s<script src="api/x.js"></script>\n%s</body></html>\n' % (body, tags)


# Ядро: общее для карточек (cardRegister, esc) и своё (coreOnly)
CORE = ("function cardRegister(id, spec){ REG[id] = spec; }\n"
        "const REG = {};\n"
        "function esc(s){ return String(s); }\n"
        "function coreOnly(){ return 1; }\n")
START = "function start(){ return Object.keys(REG).length; }\n"
# Чистая карточка: зовёт только общее, имена с приставкой, чужие имена — в тексте строк (не вся строка,
# без «имя(» и кавычек вокруг), комментариях, регулярных выражениях, свойствах и ключах
CAM = ("// coreOnly и srvTab здесь — комментарий\n"
       "function camTab(n){\n"
       "  const re = /coreOnly|srvTab/g;\n"
       "  const o = { coreOnly: 1, srvTab : 2 };\n"
       "  return `<b>coreOnly ${esc(n.coreOnly)}</b>` + \"вкладка srvTab\" + 'coreOnly, srvTab' + o.srvTab + n?.coreOnly + re.source;\n"
       "}\n"
       "cardRegister(\"vms.camera/1\", { tab: camTab });\n")
SRV = ("function srvTab(n){ return esc(n.name); }\n"
       "cardRegister(\"vms.server/1\", { tab: srvTab });\n")


def make(d, core=CORE, cam=CAM, srv=SRV, start=START, shared=("cardRegister", "esc"), links=(), body=""):
    """Набор: js/core.js, cards/vms.camera.js, cards/vms.server.js, js/start.js; cards_api.json и
    cards.allow.json — в d. cam/srv = None — файла и тега нет."""
    paths = ["js/core.js"]
    put(d, "js/core.js", core)
    if cam is not None:
        put(d, "cards/vms.camera.js", cam)
        paths.append("cards/vms.camera.js")
    if srv is not None:
        put(d, "cards/vms.server.js", srv)
        paths.append("cards/vms.server.js")
    put(d, "js/start.js", start)
    paths.append("js/start.js")
    put(d, "index.html", html(*paths, body=body))
    put(d, "css/app.css", "body{margin:0}\n")
    put(d, "api/x.js", "var x = 1;\n")
    put(d, "cards_api.json", json.dumps({"shared": list(shared)}))
    put(d, "cards.allow.json", json.dumps({"links": [{"from": f, "to": t} for f, t in links]}))


def run(d, name="index.html"):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = check_cards.main(os.path.join(d, name), api=os.path.join(d, "cards_api.json"),
                                allow=os.path.join(d, "cards.allow.json"))
    return code, out.getvalue()


def tmpdir():
    return tempfile.TemporaryDirectory(prefix="check-cards-", dir=TMP)


def case(what, want, must=(), mustnot=(), **kw):
    with tmpdir() as d:
        make(d, **kw)
        c, out = run(d)
    good = c == want and all(s in out for s in must) and not any(s in out for s in mustnot)
    ok(good, "%s: код %d (ждали %d)" % (what, c, want))
    if not good:
        print("     " + out.strip().replace("\n", "\n     "))


# ── карточек нет ──
with tmpdir() as d:
    put(d, "index.html", "<!DOCTYPE html><html><body><script>function f(){}</script></body></html>\n")
    c, out = run(d)
    ok(c == 0 and "карточек нет" in out, "цельная страница: «карточек нет», код 0 (%s)" % out.strip())
with tmpdir() as d:
    make(d, cam=None, srv=None)
    c, out = run(d)
    ok(c == 0 and "карточек нет" in out, "набор без cards/: «карточек нет», код 0 (%s)" % out.strip())

# ── чистые карточки ──
case("две карточки зовут только общее; чужие имена в строках, комментариях, регулярных выражениях, свойствах и ключах — не ссылки",
     0, mustnot=("правило",))

# ── правило 1: карточка не ссылается на другую карточку ──
case("правило 1: карточка камеры зовёт srvTab карточки сервера", 1,
     must=("правило 1", "cards/vms.camera.js:", "srvTab", "cards/vms.server.js"),
     cam=CAM + "function camMore(n){ return srvTab(n); }\n")
case("правило 1: ссылка внутри ${…} шаблона", 1, must=("правило 1", "srvTab"),
     cam=CAM + "function camMore(n){ return `x${srvTab(n)}y`; }\n")
case("правило 1: «...имя» — ссылка, не свойство", 1, must=("правило 1", "srvTab"),
     cam=CAM + "const camAll = [...srvTab];\n")

# ── правило 2: ядро не ссылается на имена карточек ──
case("правило 2: ядро зовёт camTab напрямую", 1,
     must=("правило 2", "js/start.js:", "camTab", "cards/vms.camera.js"),
     start=START + "function open(n){ return camTab(n); }\n")
case("правило 2: «REG.camTab» в ядре — свойство, не ссылка", 0, mustnot=("правило",),
     start=START + "function open(n){ return REG.camTab; }\n")

# ── правило 3: из ядра — только общее ──
case("правило 3: карточка берёт coreOnly, которого нет в cards_api.json", 1,
     must=("правило 3", "cards/vms.server.js:", "coreOnly", "cards_api.json"),
     srv=SRV + "function srvMore(){ return coreOnly(); }\n")
case("правило 3: coreOnly в списке общего — не отказ", 0, mustnot=("правило",),
     srv=SRV + "function srvMore(){ return coreOnly(); }\n", shared=("cardRegister", "esc", "coreOnly"))
case("правило 3: cardRegister — имя ядра, без списка общего — отказ", 1, must=("правило 3", "cardRegister"),
     shared=("esc",))

# ── правило 5: имена не повторяются ──
case("правило 5: карточка объявляет имя ядра", 1,
     must=("правило 5", "cards/vms.camera.js:", "coreOnly", "js/core.js"),
     cam=CAM + "function coreOnly(){ return 2; }\n")
case("правило 5: две карточки объявляют одно имя", 1,
     must=("правило 5", "render", "cards/vms.camera.js", "cards/vms.server.js"),
     cam=CAM + "function render(){}\n", srv=SRV + "function render(){}\n")

# ── список-исключение ──
case("сцепка из cards.allow.json — не отказ", 0, mustnot=("правило",),
     cam=CAM + "function camMore(n){ return srvTab(n); }\n", links=[("cards/vms.camera.js", "srvTab")])
case("сцепка правила 2 из cards.allow.json — не отказ", 0, mustnot=("правило",),
     start=START + "function open(n){ return camTab(n); }\n", links=[("js/start.js", "camTab")])
case("сцепка правила 5 из cards.allow.json — не отказ", 0, mustnot=("правило",),
     cam=CAM + "function coreOnly(){ return 2; }\n", links=[("cards/vms.camera.js", "coreOnly")])
case("строка списка, сцепки которой больше нет: «убери строку»", 1,
     must=("убери строку", "cards/vms.camera.js", "srvTab"), links=[("cards/vms.camera.js", "srvTab")])

# ── обработчики по имени в строке (onEv, rcRun, onEvParse, data-on-*): зовёт window[имя] ──
case("правило 3: onEv(\"click\",[\"coreOnly\"]) — вызов функции ядра по имени в строке", 1,
     must=("правило 3", "coreOnly", "переименованием"), srv=SRV + "function srvMore(id){ return onEv(\"click\",[\"coreOnly\",id]); }\n")
case("правило 3: строка для onEvParse «coreOnly();x()»", 1, must=("правило 3", "coreOnly"),
     srv=SRV + "const srvAct = \"coreOnly();srvTab('a')\";\n")
case("правило 1: data-on-click='[[\"srvTab\"]]' в тексте шаблона карточки камеры", 1, must=("правило 1", "srvTab"),
     cam=CAM + "function camBtn(){ return `<b data-on-click='[[\"srvTab\",1]]'>x</b>`; }\n")
case("правило 2: data-on-click='[[\"camTab\"]]' в разметке index.html", 1, must=("правило 2", "index.html", "camTab"),
     body="<button data-on-click='[[\"camTab\"]]'>x</button>\n")
case("правило 2: строка-имя функции карточки в ядре", 1, must=("правило 2", "js/start.js:", "camTab"),
     start=START + "function open(n){ return window[\"camTab\"](n); }\n")
case("строка, равная имени не-функции (const REG), — не ссылка", 0, mustnot=("правило",),
     srv=SRV + "function srvMore(){ return [\"REG\", 'REG()']; }\n")
case("строка-текст со словом-функцией без скобок и кавычек — не ссылка", 0, mustnot=("правило",),
     srv=SRV + "function srvMore(){ return \"нажми coreOnly здесь\"; }\n")

# ── плохой список ──
with tmpdir() as d:
    make(d)
    put(d, "cards.allow.json", "{не json")
    c, out = run(d)
    ok(c == 1 and "cards.allow.json" in out, "битый cards.allow.json: код 1 с именем файла (%s)" % out.strip())

# ── check_set.py зовёт check_cards и пробрасывает код ──
with tmpdir() as d:
    make(d, cam=CAM + "function camMore(n){ return srvTab(n); }\n")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        c = check_set.main(os.path.join(d, "index.html"), roundtrip=False, outline=False,
                           cards={"api": os.path.join(d, "cards_api.json"), "allow": os.path.join(d, "cards.allow.json")})
    ok(c == 1 and "правило 1" in out.getvalue(), "check_set.py: нарушение в карточке — код 1 (%s)" % out.getvalue().strip()[-200:])
with tmpdir() as d:
    make(d, cam=None, srv=None)
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp.py"), os.path.join(d, "index.html")], capture_output=True, text=True)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        c = check_set.main(os.path.join(d, "index.html"), roundtrip=False, outline=False)
    ok(c == 0 and "карточек нет" in out.getvalue(), "check_set.py: набор без cards/ — «карточек нет», код 0 (%s)" % out.getvalue().strip()[-200:])

print("\n%s" % ("все проверки прошли" if not failed else "не прошло: %d" % failed))
sys.exit(1 if failed else 0)
