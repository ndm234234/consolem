#!/usr/bin/env python3
"""Самопроверка tools/mechanism.py: раскладки дерева в наборах (L1–L7), разделы приложения (S1–S7) и граница механизма (B1–B5).

Каждый случай — копия живого набора или контракта с одной порчей: проверка обязана её назвать. Живые наборы
и живой контракт обязаны проходить без отказов.

Запуск из корня репозитория, после правки tools/mechanism.py:
  python3 tools/check_mechanism.py
Код выхода 1, если хоть одна проверка не прошла.
"""
import copy
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from mechanism import LIMIT_KEYS, REFERENCE_KEYS, SECTION_OPS, VMS_WORDS, border_problems, layout_problems, section_problems  # noqa: E402

failed = 0


def ok(cond, what):
    global failed
    print(("PASS " if cond else "FAIL ") + what)
    if not cond:
        failed += 1


def load(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return json.load(f)


dup = copy.deepcopy


def layout(fx, lid):
    return next(x for x in fx["layouts"] if x["id"] == lid)


def servers(fx):
    return layout(fx, "servers")


def folders(fx):
    return layout(fx, "folders")


def models(fx):
    return layout(fx, "agent.models")


demo = load("api/fixtures/demo.json")
agents = load("api/fixtures/agents.json")
spec = load("api/openapi.json")

live = layout_problems(demo) + layout_problems(agents)
ok(live == [], "живые наборы: раскладки целы" + ("" if not live else ": " + "; ".join(live)))
for name in ("one-domain", "large"):
    got = layout_problems(load(f"api/fixtures/{name}.json"), name)
    ok(got == [], f"собранный набор {name}: раскладки целы" + ("" if not got else ": " + "; ".join(got)))

x = dup(demo); x["layouts"].append(dict(x["layouts"][0]))
ok(any("folders" in p and "повтор" in p for p in layout_problems(x)), "L1: повтор id")
x = dup(demo); servers(x)["place"][1]["group"] = "нет"
ok(any("нет" in p and "groups" in p for p in layout_problems(x)), "L2: группа не объявлена")
x = dup(demo); servers(x)["place"][2].pop("ref")
ok(any("ref" in p for p in layout_problems(x)), "L3: by ref без ref")
x = dup(demo); servers(x)["place"][1].pop("group")
ok(any("group" in p for p in layout_problems(x)), "L3: by group без group")
x = dup(demo); servers(x)["place"][0]["where"]["property"] = "нетТакого"
ok(any("нетТакого" in p for p in layout_problems(x)), "L4: свойства нет у вида")
x = dup(agents); models(x)["place"][1]["ref"] = {"kinds": ["agent.нет"]}
ok(any("agent.нет" in p for p in layout_problems(x)), "L5: вид не объявлен")
x = dup(demo); folders(x)["hide"] = {"implements": ["vms.нет/1"]}
ok(any("vms.нет/1" in p for p in layout_problems(x)), "L5: профиль не объявлен")
x = dup(demo); folders(x)["place"] = [p for p in folders(x)["place"] if p["by"] != "folders"]
ok(any("folders" in p and "by: folders" in p for p in layout_problems(x)), "L6: папки без правила папок")
x = dup(demo); x["layouts"] = []
ok(any("getTreeChildren" in p for p in layout_problems(x)), "L7: дерево объявлено, раскладок нет")
x = dup(demo); del x["layouts"]
ok(any("getTreeChildren" in p for p in layout_problems(x)), "L7: дерево объявлено, раздела layouts нет")
x = dup(demo); x["layouts"] = []
x["reference"]["capabilities"]["operations"].remove("getTreeChildren")
ok(layout_problems(x) == [], "L7: без getTreeChildren раскладки не нужны")
x = dup(demo); servers(x)["place"][1]["group"] = "нет"
got = layout_problems(x, "one-domain")
ok(got and all(p.startswith("one-domain: раскладка servers: ") for p in got), "отказ называет набор и раскладку")

live = section_problems(demo, "demo") + section_problems(agents, "agents")
ok(live == [], "живые наборы: разделы целы" + ("" if not live else ": " + "; ".join(live)))
for name in ("one-domain", "large"):
    got = section_problems(load(f"api/fixtures/{name}.json"), name)
    ok(got == [], f"собранный набор {name}: разделы целы" + ("" if not got else ": " + "; ".join(got)))
x = dup(demo); x["reference"]["capabilities"]["sections"].append({"id": "objects"})
ok(any("objects" in p and "повтор" in p for p in section_problems(x, "demo")), "S1: повтор id раздела")
x = dup(agents); x["reference"]["capabilities"]["operations"].remove("listRules")
got = section_problems(x, "agents")
ok(any("automation" in p and "listRules" in p and p.startswith("agents: раздел automation без операций") for p in got), "S2: раздел без своей операции")
x = dup(demo); x["reference"]["capabilities"]["sections"].append({"id": "Bad id"})
ok(any("Bad id" in p for p in section_problems(x, "demo")), "S3: id не по шаблону")
x = dup(demo); x["reference"]["capabilities"]["sections"] = [s_ for s_ in x["reference"]["capabilities"]["sections"] if s_["id"] != "vms.export"]
ok(any("vms.export" in p and "demo" in p for p in section_problems(x, "demo")), "S4: demo без раздела vms.export")
x = dup(demo); x["reference"]["capabilities"]["sections"].append({"id": "незнакомый"})
ok(not any("незнакомый" in p and "без операций" in p for p in section_problems(x, "demo")), "S2: незнакомый код не судится по операциям")
x = dup(demo); del x["reference"]["capabilities"]["sections"]
ok(section_problems(x, "agents") == [], "нет поля sections — клиент выводит разделы сам")
ok(SECTION_OPS["vms.export"] == ["listExports"] and list(SECTION_OPS) == ["objects", "automation", "access", "settings", "vms.export", "journal", "vms.learn"], "SECTION_OPS: таблица кодов")


def trees(*more, **objects):
    """Набор agents с разделами-деревьями: objects с полями objects, за ним more."""
    fx = dup(agents)
    fx["reference"]["capabilities"]["sections"] = [{"id": "objects", **objects}, *more]
    return fx


MODELS = {"id": "agent.models", "layouts": ["agent.models"]}
ok(section_problems(trees(MODELS), "agents") == [], "S5–S7: раздел с деревом объявлен верно")
ok(section_problems(trees(MODELS, layouts=["folders", "agent.pipelines"]), "agents") == [], "S5–S7: objects со своими раскладками")
ok(any("agent.none" in p for p in section_problems(trees({"id": "agent.x", "layouts": ["agent.none"]}), "agents")), "S5: раскладки нет в наборе")
ok(any("в двух разделах: objects и agent.models" in p for p in section_problems(trees(MODELS, layouts=["agent.models"]), "agents")), "S5: раскладка в двух разделах")
ok(any("свой экран" in p for p in section_problems(trees({"id": "journal", "layouts": ["agent.models"]}), "agents")), "S6: layouts у раздела со своим экраном")
ok(any("setupUi" in p for p in section_problems(trees({**MODELS, "setupUi": {"mode": "iframe"}}), "agents")), "S6: layouts вместе с setupUi")
x = trees(MODELS); x["reference"]["capabilities"]["operations"].remove("listUnits")
ok(any("agent.models с layouts без операций listUnits" in p for p in section_problems(x, "agents")), "S7: раздел с деревом без операции")

s = dup(spec); s["components"]["schemas"]["TreeLayout"]["description"] += " Камеры"
ok(any("TreeLayout" in p and "камер" in p for p in border_problems(s)), "B5: слово VMS в механизме")
s = dup(spec); s["components"]["schemas"]["PlaceRule"]["properties"]["by"]["description"] += " под сервером"
ok(any("PlaceRule" in p and "сервер" in p for p in border_problems(s)), "B5: слово VMS во вложенном описании")
s = dup(spec); s["paths"]["/tree/paths"]["get"]["description"] += " и хранилищ"
ok(any("/tree/paths" in p and "хранилищ" in p for p in border_problems(s)), "B5: слово VMS в описании пути /tree/*")
s = dup(spec); s["paths"]["/tree/children"]["get"]["parameters"][0]["description"] += " VMS"
ok(any("/tree/children" in p and "VMS" in p for p in border_problems(s)), "B5: слово VMS в параметре пути")
for sch in ("Unit", "UnitBrief"):
    s = dup(spec); s["components"]["schemas"][sch]["properties"]["domainId"]["description"] = "Область системы (домен) сервера"
    ok(any(f"{sch}.domainId" in p and "сервер" in p for p in border_problems(s)), f"B5: слово VMS в {sch}.domainId")
s = dup(spec); s["components"]["schemas"]["AppSection"]["description"] += " Камеры"
ok(any("AppSection" in p and "камер" in p for p in border_problems(s)), "B5: слово VMS в AppSection")
s = dup(spec); s["components"]["schemas"]["Capabilities"]["properties"]["sections"]["description"] += " и архив"
ok(any("Capabilities.sections" in p and "архив" in p for p in border_problems(s)), "B5: слово VMS в Capabilities.sections")
x = dup(demo); del x["reference"]["capabilities"]["sections"]
ok(any("sections" in p for p in section_problems(x, "demo")), "S4: у demo нет поля sections")
ok(VMS_WORDS == ("камер", "сервер", "видео", "архив", "детектор", "хранилищ", "VMS"), "B5: список слов VMS")

# B1–B4 (0.32.0): механизм без путей домена, без enum у кодов каталога правил, Reference и Reference.limits — только механизм
s = dup(spec); s["paths"]["/domains/x"] = {"get": {"operationId": "x"}}
ok(any(p.startswith("/domains/x:") and "B1" in p for p in border_problems(s)), "B1: путь /domains/…")
s = dup(spec); s["components"]["schemas"]["RuleCheck"]["properties"]["what"]["enum"] = ["online", "record"]
ok(any("RuleCheck.what" in p and "B2" in p for p in border_problems(s)), "B2: enum у RuleCheck.what")
s = dup(spec); s["components"]["schemas"]["RuleCondition"]["properties"]["kind"]["enum"] = ["time"]
ok(any("RuleCondition.kind" in p and "B2" in p for p in border_problems(s)), "B2: enum у RuleCondition.kind")
s = dup(spec); s["components"]["schemas"]["RuleTarget"]["properties"]["include"]["items"]["properties"]["area"]["enum"] = ["folder"]
ok(any("RuleTarget.include[].area" in p and "B2" in p for p in border_problems(s)), "B2: enum у RuleTarget.include[].area")
s = dup(spec); s["components"]["schemas"]["Reference"]["properties"]["ruleTargets"]["properties"]["areas"]["items"]["enum"] = ["folder"]
ok(any("Reference.ruleTargets.areas" in p and "B2" in p for p in border_problems(s)), "B2: enum у Reference.ruleTargets.areas[]")
s = dup(spec); s["paths"]["/tree/children"]["get"]["parameters"][0]["schema"]["enum"] = ["folders"]
ok(any("/tree/children" in p and "layout" in p and "B2" in p for p in border_problems(s)), "B2: enum у параметра layout")
s = dup(spec); s["components"]["schemas"]["Reference"]["properties"]["recordModes"] = {"type": "array"}
ok(any("Reference.recordModes" in p and "B3" in p for p in border_problems(s)), "B3: Reference.recordModes")
s = dup(spec); s["components"]["schemas"]["Reference"]["properties"]["limits"]["properties"]["ipScanMax"] = {"type": "integer"}
ok(any("Reference.limits.ipScanMax" in p and "B4" in p for p in border_problems(s)), "B4: Reference.limits.ipScanMax")
ok(REFERENCE_KEYS == ("ruleActions", "ruleConditions", "ruleChecks", "ruleControls", "ruleFeatures", "ruleStoredOnly", "ruleFields", "ruleStarts", "ruleTargets",
                      "ruleCrossDomainActions", "templateVars", "access", "limits", "capabilities"), "B3: ключи Reference механизма")
ok(LIMIT_KEYS == ("pageMax", "idsMax", "selectMax", "watchMax", "scanPartsMax", "fileMaxBytes", "filesPerTurnMax", "fileTypes", "ruleDepth"), "B4: ключи Reference.limits механизма")

got = border_problems(spec)
ok(got == [], "живой контракт: граница цела (B1–B5)" + ("" if not got else ": " + "; ".join(got)))

print(f"RESULT {'fail' if failed else 'pass'}")
sys.exit(1 if failed else 0)
