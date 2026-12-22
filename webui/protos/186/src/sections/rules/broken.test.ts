import { expect, test } from "vitest";
import type { Rule, RuleFire } from "../../core/api/gen/contract.schemas";
import { brokenRules } from "./broken";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const rule = (id: string, more: Partial<Rule> = {}) =>
  ({ id, name: id, enabled: true, mute: null, steps: [], ...more }) as unknown as Rule;
const fire = (at: string, state: string, result = state) =>
  ({ id: at, at: `2026-12-22T${at}:00Z`, result, steps: [{ state }] }) as unknown as RuleFire;
const ids = (rules: Rule[], fires: Record<string, RuleFire[]>) =>
  brokenRules(rules, new Map(Object.entries(fires)), NOW).map((b) => `${b.rule.id}:${b.bad}`);

test("не работает — только правило, у которого последний запуск закончился отказом", () => {
  const rules = [rule("сломано"), rule("починилось"), rule("исправно"), rule("не запускалось")];
  expect(
    ids(rules, {
      сломано: [fire("09:00", "fail"), fire("11:00", "fail"), fire("08:00", "ok")],
      починилось: [fire("09:00", "fail"), fire("10:00", "ok")],
      исправно: [fire("09:00", "ok")],
    }),
  ).toEqual(["сломано:2"]);
});

test("пропущенный запуск после отказа ничего не доказывает; выключенное и заглушённое правило — не сбой", () => {
  const fires = [fire("09:00", "fail"), fire("10:00", "skip", "skip")];
  const rules = [
    rule("пропуск"),
    rule("выключено", { enabled: false }),
    rule("только журнал", { logOnly: true }),
    rule("заглушено", { mute: { until: "2026-12-22T13:00:00Z" } as Rule["mute"] }),
  ];
  const all = Object.fromEntries(rules.map((r) => [r.name, fires]));
  expect(ids(rules, all)).toEqual(["пропуск:1"]);
});

test("свежий отказ — первым", () => {
  expect(
    ids([rule("старый"), rule("новый")], { старый: [fire("07:00", "fail")], новый: [fire("11:00", "fail")] }),
  ).toEqual(["новый:1", "старый:1"]);
});
