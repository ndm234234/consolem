import { expect, test } from "vitest";
import { editsOf } from "../core/draft/draft";

test("правки плана: вложенное — по полям, список и null — целиком", () => {
  const patch = { name: "Вход", properties: { rec: { mode: "off" }, tags: ["a"], archive: null } };
  expect(editsOf(patch as Parameters<typeof editsOf>[0])).toEqual([
    { path: ["name"], value: "Вход" },
    { path: ["properties", "rec", "mode"], value: "off" },
    { path: ["properties", "tags"], value: ["a"] },
    { path: ["properties", "archive"], value: undefined },
  ]);
});
