import { describe, expect, test } from "vitest";
import type { Rule, RuleContent, RuleStep, UnitKind } from "../../core/api/gen/contract.schemas";
import { findings, loops, sharing, type Plant } from "./audit";
import { actionOptions, eventName, eventOf, strayKind, eventOptions } from "./catalog";
import { changesOf, listOps, type Show } from "./changes";
import { serverParts } from "./serverParts";
import {
  allSteps,
  branchesOf,
  emptyRule,
  errorPlace,
  moved,
  NO_TARGET,
  nestedCount,
  unitIds,
  withTriggers,
  type UnitStep,
} from "./model";
import { pageOption, parsePage, parseSeed, seedOf, type Page } from "../../core/nav/rulesPage";

const on = (uid: string) => ({ ...NO_TARGET, include: [{ uid }] });
const motion = (uid: string) => ({ source: "unit" as const, event: "motion", target: on(uid), match: {} });
const rule = (id: string, more: Partial<Rule> = {}): Rule => ({
  ...emptyRule("event", id),
  id,
  createdAt: "",
  createdBy: "",
  changedAt: "",
  changedBy: "",
  mute: null,
  order: Number(id.replace(/\D/g, "")),
  version: "1",
  enabled: true,
  ...more,
});
const runs = (ruleId: string) => ({ source: "rule" as const, action: "runrule", ruleId });

describe("каталог из видов", () => {
  const label = (text: string) => ({ text });
  const kind = (code: string, events: string[], actions: [string, string][]): UnitKind => ({
    kind: code,
    label: label(code),
    parents: [],
    schema: {},
    events: events.map((id) => ({ id, label: label(id) })),
    actions: actions.map(([id, l]) => ({ id, label: label(l), execution: "instant", ruleAction: true })),
  });
  const kinds = new Map(
    [
      kind("cam", ["motion"], [["off", "Выключить камеру"]]),
      kind("in", ["motion", "io"], [["off", "Выключить вход"]]),
    ].map((k) => [k.kind, k]),
  );
  test("одно событие разных видов — один пункт", () => {
    const list = eventOptions(kinds);
    expect(list.map((o) => [o.event.id, o.kinds])).toEqual([
      ["motion", ["cam", "in"]],
      ["io", ["in"]],
    ]);
    expect(eventOf(list, { event: "io" })?.kinds).toEqual(["in"]);
  });
  test("один код, а имена разные — пункт на каждое имя; событие о всех видах — со всеми именами", () => {
    const failed = (code: string) => {
      const k = kind(code, [], []);
      return { ...k, events: [{ id: "failed", label: label(`${code}: сбой`) }] };
    };
    const list = eventOptions(new Map(["pipe", "agent"].map((code) => [code, failed(code)])));
    expect(list.map((o) => [eventName(o, (l) => l.text), o.kinds])).toEqual([
      ["pipe: сбой", ["pipe"]],
      ["agent: сбой", ["agent"]],
    ]);
    expect(new Set(list.map((o) => o.key)).size).toBe(2);
    expect(eventOf(list, { event: "failed", kinds: ["agent"] })).toBe(list[1]);
    const both = eventOf(list, { event: "failed" });
    expect(both && [eventName(both, (l) => l.text), both.kinds, both.key]).toEqual([
      "pipe: сбой, agent: сбой",
      ["pipe", "agent"],
      "",
    ]);
    // Вид, у которого события нет: система откажет, пункт выбирают заново
    expect(strayKind(list, { event: "failed", kinds: ["agent", "gone"] })).toBe("gone");
    expect(eventOf(list, { event: "failed", kinds: ["agent", "gone"] })?.key).toBe("");
  });
  test("команда с одним кодом — один пункт с подписями всех видов", () => {
    expect(actionOptions(kinds).map((o) => [o.id, o.labels.length, o.kinds])).toEqual([["off", 2, ["cam", "in"]]]);
  });
  test("«Выключить» есть и у детектора — пункт «…устройство» над всеми видами; только у камеры — прежний", () => {
    const camera = { ...kind("cam", [], [["disable", "Выключить"]]), implements: ["vms.camera/1"] };
    const found = (...list: UnitKind[]) =>
      actionOptions(new Map(list.map((k) => [k.kind, k]))).map((o) => [o.labels[0]?.key, o.kinds]);
    expect(found(camera)).toEqual([["rules.step.disable", ["cam"]]]);
    expect(found(camera, kind("det", [], [["disable", "Выключить детектор"]]))).toEqual([
      ["rules.step.disableAny", ["cam", "det"]],
    ]);
  });
});

describe("модель правила", () => {
  test("окно сбора есть, только когда ждут все события", () => {
    const c = emptyRule("event", "x");
    const two = withTriggers(c, [motion("a"), motion("b")]);
    expect(two.windowSec).toBe(30);
    expect(withTriggers({ ...two, whenLogic: "any" }, two.triggers).windowSec).toBe(0);
    expect(withTriggers(two, [motion("a")]).windowSec).toBe(0);
  });
  test("шаги со вложенными и объекты правила", () => {
    const step = {
      control: "check" as const,
      what: "online",
      target: on("x"),
      yes: [{ control: "abort" as const }],
      no: [],
    };
    expect(allSteps([step])).toHaveLength(2);
    expect(nestedCount(step)).toBe(1);
    expect(unitIds([{ ...emptyRule("event", "r"), triggers: [motion("b")], steps: [step] }])).toEqual(["b", "x"]);
  });
  test("перестановка", () => {
    expect(moved([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moved([1, 2], 1, 1)).toEqual([1, 2]);
  });
  test("ошибка сервера — у своей карточки", () => {
    expect(errorPlace("steps", "action.notDeclared")).toBe("steps");
    expect(errorPlace(undefined, "trigger.noTarget")).toBe("triggers");
    expect(errorPlace(undefined, "cond.scheduleGone")).toBe("conditions");
    expect(errorPlace("name", "")).toBe("rule");
  });
});

test("план: что изменилось", () => {
  const was = { ...emptyRule("event", "Было"), triggers: [motion("a")] };
  const now: RuleContent = { ...was, name: "Стало", triggers: [motion("a"), motion("b")], whenLogic: "all" };
  const show: Show = {
    label: (key, n) => `${key} ${n ?? ""}`.trim(),
    content: (f: keyof RuleContent, c: RuleContent) => (f === "name" ? c.name : ""),
    trigger: (x: { target: unknown }) => JSON.stringify(x.target).slice(0, 5),
    condition: () => "",
    step: () => "",
    branch: () => "",
    moved: (from, to) => `${from}→${to}`,
    hint: () => "",
  };
  expect(changesOf(was, now, show).map((c) => [c.label, c.before])).toEqual([
    ["rules.f.name", "Было"],
    ["rules.f.triggerN 2", "—"],
  ]);
});
test("план: удалили первый из трёх — одна строка, переставили — перемещение", () => {
  const ops = (a: string, b: string) => listOps(a.split("|"), b.split("|"), (x) => x).filter((o) => o.kind !== "same");
  expect(ops("a|b|c", "b|c")).toEqual([{ kind: "edit", from: 0 }]);
  expect(ops("a|b|c", "a|c|b")).toMatchObject([{ kind: "move" }]);
  expect(ops("a|b", "a|x")).toEqual([{ kind: "edit", from: 1, to: 1 }]);
});
test("план: переехал тот, кого переносили, а не сосед", () => {
  // Число у буквы — когда её переносили
  const ops = (a: string, b: string) =>
    listOps(
      a.split("|"),
      b.split("|"),
      (x) => x.charAt(0),
      (x) => Number(x.slice(1)),
    ).filter((o) => o.kind !== "same");
  expect(ops("a|b", "b1|a")).toEqual([{ kind: "move", from: 1, to: 0 }]);
  expect(ops("a|b", "b|a1")).toEqual([{ kind: "move", from: 0, to: 1 }]);
  // Двигали обоих — последний
  expect(ops("a|b", "b1|a2")).toEqual([{ kind: "move", from: 0, to: 1 }]);
  expect(ops("a|b", "b2|a1")).toEqual([{ kind: "move", from: 1, to: 0 }]);
  // Переносили все, а с места ушёл один: лишних строк нет
  expect(ops("a|b|c|d", "b1|c2|d3|a")).toEqual([{ kind: "move", from: 0, to: 3 }]);
  // Вернули на место
  expect(ops("a|b", "a2|b1")).toEqual([]);
});

const uids = (x: { target?: RuleContent["triggers"][number]["target"] }) => (x.target?.include ?? []).map((i) => i.uid);
const plant: Plant = {
  issues: () => [],
  ofStep: uids,
  ofTrigger: uids,
  name: (uid) => uid,
  host: (uid) => uid,
  down: () => null,
  step: () => "",
};
describe("проверка правил", () => {
  test("правила по кругу", () => {
    const list = [
      rule("1", { steps: [runs("2")] }),
      rule("2", { steps: [runs("1")] }),
      rule("3", { steps: [runs("1")] }),
    ];
    expect(loops(list).map((l) => l.map((r) => r.id))).toEqual([["1", "2"]]);
  });
  test("одно событие у нескольких правил", () => {
    const list = [rule("2", { triggers: [motion("a")] }), rule("1", { triggers: [motion("a")] }), rule("3")];
    const first = list[0];
    expect(first && sharing("2", first, list, plant.ofTrigger).map((r) => r.id)).toEqual(["1", "2"]);
  });
  test("реле и вход одного устройства, недоступное реле", () => {
    const relay: UnitStep = { type: "unitAction", action: "output", target: on("relay"), params: {} };
    const input = { ...motion("input"), event: "io.input" };
    const list = [rule("1", { steps: [relay] }), rule("2", { triggers: [input] })];
    expect(
      findings(list, () => true, 0, { ...plant, host: () => "box", down: () => ({ why: "off", text: "" }) }),
    ).toMatchObject([
      { code: "relayLoop", rule: { id: "1" }, others: [{ id: "2" }], values: { names: "«2»" } },
      { code: "downOne", rule: { id: "1" } },
    ]);
  });
  test("находки", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    const list = [rule("1", { name: "broken" }), rule("2", { logOnly: true, logOnlySince: "2026-11-01T00:00:00Z" })];
    expect(
      findings(list, () => true, now, { ...plant, issues: (r) => (r.id === "1" ? ["x"] : []) }).map((f) => f.code),
    ).toEqual(["err", "watch"]);
  });
  test("«Не запускались 30 дней» — только правила старше 30 дней", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    const list = [
      rule("1", { createdAt: "2026-12-01T00:00:00Z" }),
      rule("2", { createdAt: "2026-10-01T00:00:00Z" }),
      rule("3"),
    ];
    const idle = findings(list, () => false, now, plant).filter((f) => f.code === "idle");
    expect(idle.map((f) => f.rule.id)).toEqual(["2", "3"]);
  });
});

test.each<Page>([
  { type: "overview" },
  { type: "rule", id: "a" },
  { type: "new", start: "manual", from: "gate" },
  { type: "new", start: "event", from: "mrec", unit: "c1" },
  { type: "new", start: "event", from: "", unit: "c1", seed: seedOf({ from: "other", match: { template: "a:b,c" } }) },
  { type: "newSchedule" },
])("страница в истории: $type", (page) => {
  expect(parsePage(pageOption(page))).toEqual(page);
});

test("событие детектора строкой страницы", () => {
  const seed = { from: "other", match: { detectorKind: "fire", template: "a:b,c=d" } };
  expect(parseSeed(seedOf(seed))).toEqual(seed);
  expect(parseSeed(seedOf({ from: "motion" }))).toEqual({ from: "motion", match: {} });
});

describe("«Сервер: не проверено» коротко", () => {
  const part = (i: number) => `«${i === 2 ? "Вход: улица" : i === 3 ? "Север; ворота" : `Камера ${i}`}»: нет связи`;
  const reason = (n: number) => Array.from({ length: n }, (_, i) => part(i + 1)).join("; ");
  test("больше трёх частей «имя»: … — части целые, имена с «: » и «; » не рвутся", () => {
    expect(serverParts({ state: "unchecked", reason: reason(15) })).toHaveLength(15);
    expect(serverParts({ state: "unchecked", reason: reason(4) })?.[2]).toBe("«Север; ворота»: нет связи");
  });
  test("три и меньше, другая причина или другое состояние — как есть", () => {
    expect(serverParts({ state: "unchecked", reason: reason(3) })).toBeNull();
    expect(serverParts({ state: "unchecked", reason: "нет связи с сервером; повтор через минуту; a; b" })).toBeNull();
    expect(serverParts({ state: "unfit", reason: reason(5) })).toBeNull();
  });
});

describe("сценарий задачи (0.85.0)", () => {
  const abort: RuleStep = { control: "abort" };
  const work: RuleStep = { control: "runWork", kind: "step-1", on: { ok: [{ control: "break" }], rejected: [abort] } };
  const loop: RuleStep = { control: "loop", maxRounds: 3, steps: [work], onExhausted: [abort] };

  test("обходит шаги веток исхода и тела цикла", () => {
    expect(branchesOf(loop).map(([key]) => key)).toEqual(["steps", "onExhausted"]);
    expect(allSteps([loop])).toEqual([loop, work, { control: "break" }, abort, abort]);
    expect(nestedCount(loop)).toBe(4);
  });
  test("называет шаги работ, чтобы прочитать их имена", () => {
    expect(unitIds([{ ...emptyRule("work", "Сценарий"), steps: [loop] }])).toEqual(["step-1"]);
  });
});
