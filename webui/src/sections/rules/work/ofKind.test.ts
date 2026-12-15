import { expect, test } from "vitest";
import type { Rule, Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { withNames } from "../../../core/rules";
import { launchText, launchFields } from "../../../form/work/launch";
import { ofKind } from "./ofKind";

const kind = (id: string, usual: Record<string, unknown>) =>
  ({
    kind: id,
    schema: {
      properties: Object.fromEntries(Object.entries(usual).map(([k, v]) => [k, { type: "string", default: v }])),
    },
  }) as unknown as UnitKind;

test("другой вид задания: его умолчания, а своё значение остаётся", () => {
  const kinds = [kind("a", { tool: "git", mode: "fast" }), kind("b", { tool: "svn", mode: "slow", extra: "x" })];
  const work = { kind: "a", name: "", domainId: "", properties: { tool: "git", mode: "own", code: "c" } };
  expect(ofKind(kinds, work, "b")).toEqual({
    kind: "b",
    properties: { tool: "svn", mode: "own", extra: "x", code: "c" },
  });
});
test("пустое поле — не своё значение; снятое умолчание — своё", () => {
  const kinds = [kind("a", { tool: "git" }), kind("b", { model: "opus", tool: "svn" })];
  const work = (properties: object) => ({ kind: "a", properties: { ...properties } });
  expect(ofKind(kinds, work({ tool: "git", model: undefined }), "b").properties).toEqual({
    model: "opus",
    tool: "svn",
  });
  expect(ofKind(kinds, work({ tool: undefined }), "b").properties["tool"]).toBeUndefined();
});
test("сценарий называют по объекту, общий ход — по первому", () => {
  const rules = [
    { id: "r1", name: "Старое" },
    { id: "r2", name: "Правило" },
  ] as Rule[];
  const unit = (name: string, scenarioId: string) => ({ name, properties: { scenarioId } }) as unknown as Unit;
  expect(withNames(rules, [unit("Новое", "r1"), unit("Второй", "r1")]).map((r) => r.name)).toEqual([
    "Новое",
    "Правило",
  ]);
});
test("значение с запятой в плане — в кавычках: оно одно", () => {
  const [field] = launchFields({ properties: { city: { type: "string", enum: ["Москва, центр", "Юг"] } } });
  expect(field && launchText(field, (id) => id)).toBe("work.launch.type.choice: «Москва, центр», Юг");
});
