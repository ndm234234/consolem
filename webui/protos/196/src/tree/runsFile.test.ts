import { expect, test } from "vitest";
import type { RuleTarget } from "../core/api/gen/contract.schemas";
import { runsFile } from "./runsFile";

const script = { parentId: "s1", domainId: "d1" };
const FILE = "C:\\Scripts\\export.py";
const target = (over: Partial<RuleTarget>): RuleTarget => ({
  include: [],
  exclude: [],
  gone: [],
  fromEvent: false,
  ...over,
});
type Rule = Parameters<typeof runsFile>[0];
const rule = (to: RuleTarget, path = FILE, from: RuleTarget | null = null) =>
  ({
    triggers: from ? [{ source: "server", event: "server.lost", target: from, match: {} }] : [],
    steps: [{ type: "unitAction", action: "program", target: to, params: { path } }],
  }) as unknown as Rule;
const runs = (r: Rule) => runsFile(r, script, FILE);

test("сервер назван сам или своим доменом; исключённый и чужой — нет", () => {
  expect(runs(rule(target({ include: [{ uid: "s1" }] })))).toBe(true);
  expect(runs(rule(target({ include: [{ area: "domain", uid: "d1" }] })))).toBe(true);
  expect(runs(rule(target({ include: [{ area: "domain", uid: "d1" }], exclude: ["s1"] })))).toBe(false);
  expect(runs(rule(target({ include: [{ uid: "s2" }] })))).toBe(false);
  // Область «сервер» — то, что он ведёт, а не он сам
  expect(runs(rule(target({ include: [{ area: "server", uid: "s1" }] })))).toBe(false);
});

test("сервер из события: его называет событие правила", () => {
  const own = target({ fromEvent: true });
  expect(runs(rule(own, FILE, target({ include: [{ uid: "s1" }] })))).toBe(true);
  expect(runs(rule(own, FILE, target({ include: [{ uid: "s2" }] })))).toBe(false);
});

test("путь Windows — без учёта регистра и косой черты, путь Linux — точно", () => {
  const here = target({ include: [{ uid: "s1" }] });
  expect(runs(rule(here, "c:/scripts/EXPORT.py"))).toBe(true);
  expect(runs(rule(here, "C:\\Scripts\\other.py"))).toBe(false);
  expect(runsFile(rule(here, "/opt/A.py"), script, "/opt/a.py")).toBe(false);
});

test("шаг внутри другого шага тоже считается", () => {
  const inner = rule(target({ include: [{ uid: "s1" }] }));
  const outer = { triggers: [], steps: [{ type: "if", then: inner.steps, else: [] }] } as unknown as Rule;
  expect(runs(outer)).toBe(true);
});
