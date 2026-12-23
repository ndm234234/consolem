import { expect, test } from "vitest";
import type { AssistPlanItem } from "../core/api/gen/contract.schemas";
import { editsOf } from "../core/draft/draft";
import { sharedValues } from "./planEdits";

test("правки плана: вложенное — по полям, список и null — целиком", () => {
  const patch = { name: "Вход", properties: { rec: { mode: "off" }, tags: ["a"], archive: null } };
  expect(editsOf(patch as Parameters<typeof editsOf>[0])).toEqual([
    { path: ["name"], value: "Вход" },
    { path: ["properties", "rec", "mode"], value: "off" },
    { path: ["properties", "tags"], value: ["a"] },
    { path: ["properties", "archive"], value: undefined },
  ]);
});

const item = (uid: string, properties: Record<string, unknown>) => ({ uid, patch: { properties } }) as AssistPlanItem;

test("план выборки: одно и то же у всех — значения; кто-то поле ещё и снимает — нет", () => {
  expect(sharedValues([item("a", { fps: 5 }), item("b", { fps: 5 })])).toEqual({ fps: 5 });
  expect(sharedValues([item("a", { fps: 5 }), item("b", { fps: 5, archive: null })])).toBeNull();
});
