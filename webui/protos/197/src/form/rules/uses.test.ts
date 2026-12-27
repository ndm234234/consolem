import { expect, test } from "vitest";
import type { Rule, RuleTarget, UnitKind } from "../../core/api/gen/contract.schemas";
import { usesOf } from "./uses";

const kind = {
  kind: "camera",
  implements: ["vms.camera/1"],
  events: [{ id: "motion" }],
  actions: [{ id: "record" }],
} as unknown as UnitKind;
const target = (uid: string): RuleTarget => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
const event = { ...target("x"), include: [], fromEvent: true };
const on = (code: string, uid: string, kinds?: string[]) => ({
  source: "unit",
  event: code,
  match: {},
  target: target(uid),
  ...(kinds && { kinds }),
});
const act = (action: string, to: RuleTarget) => ({ type: "unitAction", action, target: to, params: {} });
const uses = (rule: object) =>
  usesOf(
    { triggers: [], conditions: [], steps: [], ...rule } as unknown as Rule,
    kind,
    "cam",
    new Set(["cam", "domain"]),
  ).map((u) => `${u.what} ${u.code}`);

test("камера в событии, условии и действии", () => {
  const rule = {
    triggers: [on("motion", "cam")],
    conditions: [{ kind: "online", target: target("domain") }],
    steps: [act("record", event), { control: "ask", yes: [act("record", target("cam"))], no: [] }],
  };
  expect(uses(rule)).toEqual(["event motion", "condition online", "fromEvent record", "action record"]);
});

test("событие другого вида и чужая команда — не камера", () => {
  expect(uses({ triggers: [on("down", "domain", ["server"])], steps: [act("reboot", target("domain"))] })).toEqual([]);
});

test("ожидание события", () => {
  expect(uses({ steps: [{ control: "waitEvent", event: on("motion", "cam"), yes: [], no: [] }] })).toEqual([
    "wait motion",
  ]);
});

test("камера в любом событии шага «Ждать событие» и в ветках «Дождаться конца»", () => {
  const wait = { control: "waitEvent", event: on("door", "x"), moreEvents: [on("motion", "cam")], yes: [], no: [] };
  expect(uses({ steps: [wait] })).toEqual(["wait motion"]);
  // Веток у «Дождаться конца» может не быть или быть одна
  const after = { control: "after", sec: 60 };
  expect(uses({ steps: [after, { ...after, no: [act("record", target("cam"))] }] })).toEqual(["action record"]);
});
