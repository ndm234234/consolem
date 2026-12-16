import { expect, test } from "vitest";
import type { AssistRuleEdit } from "../core/api/gen/contract.schemas";
import { dayIn, refsIn, ruleAfter, withIds, withoutWindows } from "./rulesPlan";

const schedule = (ref: string): AssistRuleEdit => ({ table: "schedules", op: "create", ref, body: { name: ref } });
const uses = (table: "windows" | "scenarios", ref: string): AssistRuleEdit => ({
  ...{ table, op: "create", body: { scheduleId: `@${ref}` } },
});

test("ссылки на новое расписание", () => {
  expect(refsIn({ a: [{ scheduleId: "@ночь" }], b: "@" })).toEqual(["ночь"]);
  expect(withIds({ a: ["@ночь", "@нет"] }, new Map([["ночь", "s1"]]))).toEqual({ a: ["s1", "@нет"] });
});

test("окна обслуживания и их расписания выпадают", () => {
  const rules = [schedule("w"), schedule("r"), uses("windows", "w"), uses("windows", "r"), uses("scenarios", "r")];
  expect(withoutWindows({ type: "plan", rules })?.rules).toEqual([rules[1], rules[4]]);
  expect(withoutWindows({ type: "plan", rules: [schedule("w"), uses("windows", "w")] })).toBeNull();
});

test("новое правило само не работает", () => {
  const rule = (body: Record<string, unknown>) =>
    ruleAfter({ table: "scenarios", op: "create", body: { start: "event", ...body } }, null, "2026-12-08", () => true);
  expect(rule({ logOnly: false, enabled: true })).toMatchObject({
    enabled: true,
    logOnly: true,
    logOnlySince: "2026-12-08",
  });
  expect(rule({ enabled: false })).toMatchObject({ enabled: false, logOnly: false, logOnlySince: null });
});

test("без «Только журнал» новое правило — выключено, а не работает", () => {
  const edit: AssistRuleEdit = { table: "scenarios", op: "create", body: { start: "event", enabled: true } };
  expect(ruleAfter(edit, null, "2026-12-08", (name) => name !== "logOnly")).toMatchObject({
    enabled: false,
    logOnly: false,
    logOnlySince: null,
  });
});

test("день — по часам системы", () => {
  expect(dayIn("Asia/Tokyo", "2026-12-08T20:00:00Z")).toBe("2026-12-09");
});
