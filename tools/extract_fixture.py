#!/usr/bin/env python3
"""Собрать эталонный набор api/fixtures/demo.json из макета на константах.

Перенос: данные макета живут константами в HTML и достраиваются демо-генерацией
при старте. Такой макет — index.html до того, как основным стал макет через API;
он есть только в истории git (BASELINE). Скрипт открывает его в headless Chrome с остановленными
часами (CAPTURED_AT) в часовом поясе системы, после старта забирает из памяти
всё, что в продукте хранит бэкенд, и приводит к виду контракта api/openapi.json:
идентификаторы — UUID, коды вместо русских строк, числа вместо «4 ТБ», связи — id.
Запуски правил считает движок сервера (tools/fixture_fires.js) — так же, как
макет считал свои демо-запуски.

Так набор совпадал с тем, что прототип показывал до переделки. С переходом на модель объектов
(после 47d1310) api/fixtures/demo.json — набор модели, его правят руками; этот скрипт собирает
набор прежнего контракта и пишет его только в --out ФАЙЛ (сам модуль нужен compare_screens.py).

Запуск из корня репозитория:
  python3 tools/extract_fixture.py --raw /tmp/raw.json   только снимок памяти
  python3 tools/extract_fixture.py --out FILE            набор прежнего контракта в FILE (не в api/fixtures/demo.json)
  python3 tools/extract_fixture.py --source 3f9863a:index_09_one-psim.html --raw /tmp/raw.json
                                                         снимок другого макета (файл или «коммит:путь»)
"""
import argparse
import contextlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

import headless

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Последний index.html на константах — «Макет: сверка с дизайн-системой после переноса»
BASELINE = "9dc16881cebf66286e2af1bfd7bd3224d676d483:index.html"
OUT = os.path.join(ROOT, "api", "fixtures", "demo.json")
# Момент снимка: 12:00 по Москве. Демо-данные прав считают сроки от «сегодня»
CAPTURED_AT = "2026-10-29T09:00:00Z"
# Часовой пояс системы: в нём макет считает расписания и пишет время (Chrome открывается в нём)
TZ = "Europe/Moscow"

# Часы страницы стоят: new Date() и Date.now() — момент снимка
FREEZE = """<script>(()=>{const FIX=Date.parse("%s"),R=Date;
class D extends R{constructor(...a){if(a.length)super(...a);else super(FIX)}static now(){return FIX}}
window.Date=D;})();</script>""" % CAPTURED_AT

# Снимок памяти после старта: верхнеуровневые const прототипа видны из
# следующего <script>. Ссылки на объекты (домен → серверы) — id
DUMP = r"""<script>(()=>{
const refs={DEVICE_MODELS,WIZ,IPSUB,SYS:[...SYS],ARCH_KINDS,CLOUD_PROVIDERS,ARCH_STORAGE,VOL_STATES,REC_MODES,
  CLOUD_REGIONS,DEV_PARAMS,DET_TYPES,IP_SCAN_LIMIT,TRIGGER_KINDS,ACTION_KINDS,ACC_FEATURES,ACC_LV,ACC_DEFS,ACC_GF,
  ACC_GF_DEF,ACC_VIS,ACC_GLOB,ACC_RESTR,ACC_PLUGINS,ACC_TPL,ACC_TZ,ACC_TZN,ACC_STALE,ACC_SOON,DEVICE_STATUS_LABELS};
if(typeof COND_KINDS!=="undefined")Object.assign(refs,{COND_KINDS,CTL_KINDS});
const out={
  capturedAt:new Date().toISOString(),
  domains:domains.map(d=>({...d,servers:(d.servers||[]).map(s=>s.id),unallocServers:(d.unallocServers||[]).map(s=>s.id)})),
  servers,devicePool,folders,arch,gpu:SERVER_GPU,
  disks:Object.fromEntries(servers.map(s=>[s.id,serverDisks(s.id)])),
  deviceDomain:DEVICE_DOMAIN,serverDomain:SERVER_DOMAIN,
  rules,ruleFires,access:accData().srv,cellLog:accData().cellLog||[],me:ACC_ME,
  settings:SETTINGS,journal:LOG_ROWS,
  discoverySeed:DEVICE_DISCOVERY_SEED,foundPlan:FOUND_PLAN,found,
  refs
};
// Данные, которых в прототипе 09 нет: «Автоматизация» основного макета
const extra={};
if(typeof SCHEDS!=="undefined")Object.assign(extra,{scheds:SCHEDS,dayGroups:DAY_GROUPS,objModes:OBJ_MODES,
  objModeElse,maintWindows:MAINT_WINDOWS,ruleHist,ruleLayouts:RULE_LAYOUTS,ruleMonitors:RULE_MONS,ruleOffAt});
if(Object.keys(extra).length)out.extra=extra;
const el=document.createElement("script");el.type="text/plain";el.id="__dump";
el.textContent=JSON.stringify(out).replace(/</g,"\\u003c");
document.body.appendChild(el);
})();</script>"""


def read_source(source):
    """Текст макета: файл в корне репозитория или «коммит:путь» из истории git."""
    if ":" in source and not os.path.exists(os.path.join(ROOT, source)):
        return subprocess.run(["git", "show", source], cwd=ROOT, capture_output=True, encoding="utf-8",
                              check=True).stdout
    with open(os.path.join(ROOT, source), encoding="utf-8") as f:
        return f.read()


# Каталоги страницы, которые нужны ей для загрузки: код, общие файлы API и ресурсы
PAGE_DIRS = re.compile(r"^(?:api|assets|js|css|cards|proto-\d+)$")


def with_base(page, base_dir):
    """Страница с <base>, чтобы относительные пути (js/, api/, assets/) шли в base_dir."""
    return page.replace("<head>", '<head><base href="file://%s/">' % base_dir, 1)


@contextlib.contextmanager
def page_source(source):
    """(текст страницы, каталог её файлов). «ФАЙЛ» — рабочая копия, каталог — корень репозитория.
    «КОММИТ:ФАЙЛ» из истории — страница и её каталоги (js/, css/, api/ …) разворачиваются из git archive
    во временный каталог: старая страница грузит свой код, а не нынешний js/ рабочей копии. Каталог
    убирается на выходе."""
    if not (":" in source and not os.path.exists(os.path.join(ROOT, source))):
        yield read_source(source), ROOT
        return
    commit, path = source.split(":", 1)
    top = subprocess.run(["git", "ls-tree", "--name-only", commit], cwd=ROOT, capture_output=True, encoding="utf-8",
                         check=True).stdout.split("\n")
    paths = [path] + [x for x in top if PAGE_DIRS.match(x)]
    tmp = tempfile.mkdtemp(prefix="consolem-page-")
    try:
        arc = subprocess.Popen(["git", "archive", commit, "--", *paths], cwd=ROOT, stdout=subprocess.PIPE)
        subprocess.run(["tar", "-x", "-C", tmp], stdin=arc.stdout, check=True)
        arc.stdout.close()
        if arc.wait():
            raise RuntimeError("git archive %s: код выхода %d" % (commit, arc.returncode))
        with open(os.path.join(tmp, path), encoding="utf-8") as f:
            yield f.read(), tmp
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def snapshot(source=BASELINE):
    with page_source(source) as (page, base_dir):
        return _snapshot(page, base_dir)


def _snapshot(page, base_dir):
    page = with_base(page, base_dir).replace("<head>", "<head>" + FREEZE, 1)
    page = page.replace("</body>", DUMP + "</body>", 1)
    tmp = tempfile.mkdtemp(prefix="consolem-fixture-")
    try:
        path = os.path.join(tmp, "page.html")
        with open(path, "w", encoding="utf-8") as f:
            f.write(page)
        chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
        res = headless.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
             "--allow-file-access-from-files", f"--user-data-dir={tmp}/profile", "--dump-dom", "file://" + path],
            timeout=120, env=dict(os.environ, TZ=TZ))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    m = re.search(r'<script type="text/plain" id="__dump">(.*?)</script>', res.stdout, re.S)
    if not m:
        sys.exit("Снимок не получен: страница не дошла до конца старта\n" + res.stderr[-2000:])
    return json.loads(html.unescape(m.group(1)) if "&quot;" in m.group(1) else m.group(1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", help="записать снимок памяти как есть и выйти")
    ap.add_argument("--out", help="куда записать набор прежнего контракта (api/fixtures/demo.json — нельзя: там набор модели объектов)")
    ap.add_argument("--source", default=BASELINE,
                    help="макет, из которого снимать данные (по умолчанию %(default)s)")
    args = ap.parse_args()
    # Набор собирается в форме прежнего контракта (до 47d1310); api/fixtures/demo.json теперь — набор модели объектов,
    # его правят руками, и этот скрипт его не пишет
    if not args.raw and (not args.out or os.path.abspath(args.out) == OUT):
        sys.exit(f"набор прежнего контракта — только в --out ФАЙЛ, не в {OUT}: там набор модели объектов, его правят руками")
    raw = snapshot(args.source)
    if args.raw:
        with open(args.raw, "w", encoding="utf-8") as f:
            json.dump(raw, f, ensure_ascii=False, indent=1)
        print(f"Снимок: {args.raw}")
        return 0
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from fixture_normalize import normalize

    fixture = normalize(raw, CAPTURED_AT)
    # Запуски правил — движком сервера, с теми же демо-исходами, что у макета
    res = subprocess.run(["node", os.path.join(ROOT, "tools", "fixture_fires.js")], input=json.dumps(
        {"fixture": fixture, "rules": {old: uid for old, uid in normalize.ids.items() if uid.startswith("7")}}),
        capture_output=True, text=True, cwd=ROOT)
    if res.returncode:
        sys.exit("Запуски правил не посчитаны:\n" + res.stderr[-2000:])
    fixture["ruleFires"] = json.loads(res.stdout)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(fixture, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"Набор: {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
