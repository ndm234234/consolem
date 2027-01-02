#!/usr/bin/env python3
"""Проверки механизма контракта: раскладки дерева и разделы приложения в наборах, граница механизма без слов VMS.

- layout_problems(fx, name) — раскладки дерева набора (KindsList.layouts, раздел layouts набора), правила L1–L7;
- section_problems(fx, name) — разделы приложения набора (reference.capabilities.sections), правила S1–S7;
- border_problems(spec) — граница механизма (с 0.32.0): B1 нет путей /domains/…; B2 нет enum у кодов раскладки и каталога правил;
  B3 ключи Reference — только механизма (REFERENCE_KEYS); B4 ключи Reference.limits — только механизма (LIMIT_KEYS); B5 описания
  схем и путей дерева и полей области (Unit.domainId, UnitBrief.domainId) без слов VMS.

Пустой список — проверка прошла. Строки отказа: «<набор>: раскладка <id>: …», «<схема или путь>: в описании механизма «<слово>»»,
«<путь или поле>: B1…B4 …».
Вызывает tools/check_api.py; самопроверка — tools/check_mechanism.py.
"""

import re

VMS_WORDS = ("камер", "сервер", "видео", "архив", "детектор", "хранилищ", "VMS")

# B5: схемы механизма дерева и пути /tree/*, в описаниях которых нет слов VMS
TREE_SCHEMAS = ("TreeLayout", "PlaceRule", "KindSelector", "TreeGroup", "TreeNode", "TreePath", "TreePathStep", "KindsList", "AppSection")
TREE_PATH_PREFIX = "/tree/"
# B5: поля общих схем, которые называют область системы (core.domain/1)
AREA_FIELDS = ("Unit.domainId", "UnitBrief.domainId")
_TEXT_KEYS = ("description", "summary")
# B1: пути области системы — пути профилей /units/{uid}/… (с 0.29.0); пути /domains/… сняты в 0.32.0
AREA_PATH_PREFIX = "/domains/"
# B2: коды, которые система объявляет данными (раскладки — KindsList.layouts, каталог правил — reference.rule*): открытая строка
OPEN_CODES = (("RuleCondition", ("kind",)), ("RuleCheck", ("what",)), ("RuleTarget", ("include", "[]", "area")),
              ("Reference", ("ruleTargets", "areas", "[]")))
LAYOUT_PATHS = ("/tree/children", "/tree/paths")
# B3, B4: ключи справочника механизма; справочники VMS — в описаниях видов и в ответах путей профилей (с 0.32.0). Те же
# списки — REFERENCE_KEYS и LIMIT_KEYS в tests/api-read.js (тест «Справочник механизма…»): меняя один, поменять и другой
REFERENCE_KEYS = ("ruleActions", "ruleConditions", "ruleChecks", "ruleControls", "ruleFeatures", "ruleStoredOnly", "ruleFields", "ruleStarts", "ruleTargets",
                  "ruleCrossDomainActions", "templateVars", "access", "limits", "capabilities")
LIMIT_KEYS = ("pageMax", "idsMax", "selectMax", "watchMax", "scanPartsMax", "fileMaxBytes", "filesPerTurnMax", "fileTypes", "ruleDepth")


# ── раскладки дерева в наборе ──

def _declared(fx):
    """Коды видов и профили, которые объявил набор: профиль — в разделе profiles или в implements вида."""
    kinds = fx.get("kinds") or []
    codes = {k["kind"] for k in kinds}
    profiles = {p["id"] for p in fx.get("profiles") or []} | {i for k in kinds for i in k.get("implements") or []}
    return codes, profiles


def _matches(sel, kind):
    """KindSelector как x-ref: вид подходит по коду или по профилю; пустой селектор — любой вид."""
    if not sel or (not sel.get("kinds") and not sel.get("implements")):
        return True
    return kind["kind"] in (sel.get("kinds") or []) or bool(set(sel.get("implements") or []) & set(kind.get("implements") or []))


def _selectors(lay):
    """Все селекторы раскладки: (где, селектор)."""
    for key in ("show", "hide"):
        if lay.get(key):
            yield key, lay[key]
    for i, rule in enumerate(lay.get("place") or []):
        for key in ("what", "ref"):
            if rule.get(key):
                yield f"place[{i}].{key}", rule[key]


def _operations(fx):
    return ((fx.get("reference") or {}).get("capabilities") or {}).get("operations") or []


def layout_problems(fx, name="набор"):
    """Раскладки набора против его видов: L1 id уникальны; L2 group правила есть в groups; L3 у by: ref — ref, у by: group — group;
    L4 where.property есть в схеме вида под what; L5 коды и профили селекторов объявлены; L6 у folders — правило by: folders;
    L7 getTreeChildren объявлена — раскладок не меньше одной."""
    out = []
    layouts = fx.get("layouts")
    if "getTreeChildren" in _operations(fx) and not layouts:
        out.append(f"{name}: раскладка —: getTreeChildren объявлена, а раскладок нет (раздел layouts)")
    codes, profiles = _declared(fx)
    kinds = fx.get("kinds") or []
    seen = set()
    for lay in layouts or []:
        lid = lay.get("id")
        say = lambda text, lid=lid: out.append(f"{name}: раскладка {lid}: {text}")
        if lid in seen:
            say("повтор id")
        seen.add(lid)
        groups = {g.get("id") for g in lay.get("groups") or []}
        for i, rule in enumerate(lay.get("place") or []):
            by = rule.get("by")
            if by == "ref" and not (rule.get("ref") or {}).get("kinds") and not (rule.get("ref") or {}).get("implements"):
                say(f"place[{i}]: by: ref без непустого ref")
            if by == "group" and not rule.get("group"):
                say(f"place[{i}]: by: group без group")
            if rule.get("group") and rule["group"] not in groups:
                say(f"place[{i}]: группы {rule['group']} нет в groups")
            prop = (rule.get("where") or {}).get("property")
            if prop and not any(prop in ((k.get("schema") or {}).get("properties") or {}) for k in kinds if _matches(rule.get("what"), k)):
                say(f"place[{i}].where: свойства {prop} нет в схеме ни одного вида из what")
        for where, sel in _selectors(lay):
            for code in sel.get("kinds") or []:
                if code not in codes:
                    say(f"{where}: вид {code} не объявлен в наборе")
            for pid in sel.get("implements") or []:
                if pid not in profiles:
                    say(f"{where}: профиль {pid} не объявлен в наборе")
        if lid == "folders" and not any(r.get("by") == "folders" for r in lay.get("place") or []):
            say("нет правила by: folders")
    return out


# ── разделы приложения в наборе ──

# Код раздела → операции, без которых раздел показать нельзя. Порядок — порядок рельса. Раздел «vms.export» — слой VMS
SECTION_OPS = {
    "objects": ["listKinds", "listUnits", "getTreeChildren"],
    "automation": ["listRules"],
    "access": ["getAccess"],
    "settings": ["getSettings"],
    "vms.export": ["listExports"],
    "journal": ["listJournal"],
    "vms.learn": [],
}
# Разделы, у которых действует AppSection.layouts: objects и незнакомые коды
OWN_SCREEN = set(SECTION_OPS) - {"objects"}
SECTION_ID = re.compile(r"^[a-z][A-Za-z0-9_.-]*$")


def section_problems(fx, name="набор"):
    """Разделы набора (reference.capabilities.sections): S1 id уникальны; S2 у раздела из SECTION_OPS объявлены все его
    операции; S3 id по шаблону; S4 demo объявляет все коды SECTION_OPS; с 0.113.0 у layouts: S5 раскладка есть
    в наборе и названа одним разделом; S6 layouts нет у раздела со своим экраном и вместе с setupUi; S7 у раздела с layouts
    объявлены операции objects. Нет поля sections — проверять нечего (клиент выводит
    разделы из операций)."""
    caps = (fx.get("reference") or {}).get("capabilities") or {}
    if "sections" not in caps:
        return [f"{name}: нет поля sections (demo объявляет все коды SECTION_OPS)"] if name == "demo" else []
    ops = set(caps.get("operations") or [])
    out, seen = [], set()
    known, named = {lay.get("id") for lay in fx.get("layouts") or []}, {}
    for sec in caps["sections"]:
        sid = sec.get("id")
        if sid in seen:
            out.append(f"{name}: раздел {sid}: повтор id")
        seen.add(sid)
        if not isinstance(sid, str) or not SECTION_ID.match(sid):
            out.append(f"{name}: раздел {sid}: id не по шаблону {SECTION_ID.pattern}")
        lack = [o for o in SECTION_OPS.get(sid, []) if o not in ops]
        if lack:
            out.append(f"{name}: раздел {sid} без операций {', '.join(lack)}")
        if "layouts" not in sec:
            continue
        if sid in OWN_SCREEN:
            out.append(f"{name}: раздел {sid}: у него свой экран, layouts не действует")
        if "setupUi" in sec:
            out.append(f"{name}: раздел {sid}: layouts вместе с setupUi")
        lack = [o for o in SECTION_OPS["objects"] if o not in ops]
        if lack and sid != "objects":
            out.append(f"{name}: раздел {sid} с layouts без операций {', '.join(lack)}")
        for code in sec["layouts"]:
            if code not in known:
                out.append(f"{name}: раздел {sid}: раскладки {code} нет в layouts набора")
            if code in named:
                out.append(f"{name}: раскладка {code} в двух разделах: {named[code]} и {sid}")
            named.setdefault(code, sid)
    if name == "demo":
        out += [f"{name}: нет раздела {code} (demo объявляет все коды SECTION_OPS)" for code in SECTION_OPS if code not in seen]
    return out


# ── граница механизма: без слов VMS ──

def _texts(node, where):
    """Тексты описаний под узлом: (где, текст). Ключ properties — перечень полей, их имена в путь."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k in _TEXT_KEYS and isinstance(v, str):
                yield where, v
            elif k == "properties" and isinstance(v, dict):
                for field, sub in v.items():
                    yield from _texts(sub, f"{where}.{field}")
            elif isinstance(v, (dict, list)):
                yield from _texts(v, where)
    elif isinstance(node, list):
        for v in node:
            yield from _texts(v, where)


def _field(schema, steps):
    """Узел поля схемы по шагам: имя — свойство из properties, «[]» — items. Нет узла — None."""
    node = schema
    for step in steps:
        if not isinstance(node, dict):
            return None
        node = node.get("items") if step == "[]" else (node.get("properties") or {}).get(step)
    return node if isinstance(node, dict) else None


def _border_shape(spec):
    """B1–B4: пути и схемы механизма без частей VMS."""
    schemas = (spec.get("components") or {}).get("schemas") or {}
    paths = spec.get("paths") or {}
    out = [f"{p}: B1 путь области системы /domains/… — путь профиля /units/{{uid}}/…" for p in paths if p.startswith(AREA_PATH_PREFIX)]
    for name, steps in OPEN_CODES:
        node = _field(schemas.get(name) or {}, steps)
        if node is not None and "enum" in node:
            where = name + "".join("[]" if s == "[]" else "." + s for s in steps)
            out.append(f"{where}: B2 enum у кода, который объявляет система, — открытая строка")
    for p in LAYOUT_PATHS:
        for op in ((paths.get(p) or {}).values()):
            for prm in (op.get("parameters") or []) if isinstance(op, dict) else []:
                if prm.get("name") == "layout" and "enum" in (prm.get("schema") or {}):
                    out.append(f"{p}: B2 enum у параметра layout — открытая строка (KindsList.layouts)")
    ref = (schemas.get("Reference") or {}).get("properties") or {}
    out += [f"Reference.{k}: B3 ключ справочника не механизма (REFERENCE_KEYS)" for k in ref if k not in REFERENCE_KEYS]
    lim = ((ref.get("limits") or {}).get("properties")) or {}
    out += [f"Reference.limits.{k}: B4 предел не механизма (LIMIT_KEYS)" for k in lim if k not in LIMIT_KEYS]
    return out


def border_problems(spec):
    """Граница механизма: B1–B4 (_border_shape) и B5 — описания схем дерева (TREE_SCHEMAS) и операций путей /tree/* без
    слов VMS_WORDS, регистр не важен."""
    schemas = (spec.get("components") or {}).get("schemas") or {}
    places = [(n, schemas[n]) for n in TREE_SCHEMAS if n in schemas]
    # Capabilities в целом слов VMS не избегает; B5 — только описание поля sections
    sec = (((schemas.get("Capabilities") or {}).get("properties") or {}).get("sections"))
    if sec:
        places.append(("Capabilities.sections", sec))
    # Область системы (core.domain/1, с 0.28.0): Unit и UnitBrief в целом слов VMS не избегают; B5 — только поле domainId
    for name in AREA_FIELDS:
        sch, field = name.split(".")
        node = (((schemas.get(sch) or {}).get("properties") or {}).get(field))
        if node:
            places.append((name, node))
    places += [(p, item) for p, item in (spec.get("paths") or {}).items() if p.startswith(TREE_PATH_PREFIX)]
    out = _border_shape(spec)
    for name, node in places:
        for where, text in _texts(node, name):
            low = text.lower()
            for word in VMS_WORDS:
                if word.lower() in low:
                    out.append(f"{where}: в описании механизма «{word}»")
    return out


if __name__ == "__main__":
    import json
    import os
    import sys
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(root, "api", "openapi.json"), encoding="utf-8") as f:
        problems = border_problems(json.load(f))
    for n in ("demo", "one-domain", "large", "agents"):
        with open(os.path.join(root, "api", "fixtures", f"{n}.json"), encoding="utf-8") as f:
            fxn = json.load(f)
        problems += layout_problems(fxn, n) + section_problems(fxn, n)
    print("\n".join(problems) or "ok")
    sys.exit(1 if problems else 0)
