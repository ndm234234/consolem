import { expect, test } from "vitest";
import { defaults, entries, isReadOnly, namedField, tabsOf, widgetOf } from "./schema";

test("виджет: объявленный, иначе по типу; незнакомый — только чтение", () => {
  expect(widgetOf({ type: "string" })).toBe("text");
  expect(widgetOf({ type: ["integer", "null"] })).toBe("number");
  expect(widgetOf({ type: ["string", "null"], "x-ui-widget": "schedule" })).toBe("schedule");
  expect(isReadOnly({ type: "string", "x-ui-widget": "file" })).toBe(false);
  expect(widgetOf({ type: "string", writeOnly: true })).toBe("password");
  expect(widgetOf({ type: "string", format: "file" })).toBe("upload");
  expect(widgetOf({ type: "string", format: "server-file" })).toBe("path");
  expect(widgetOf({ type: ["string", "null"], format: "server-folder" })).toBe("path");
  expect(widgetOf({ type: "array", items: { "x-ref": { implements: ["a/1"] } } })).toBe("refs");
  expect(widgetOf({ type: "object", properties: { a: { type: "string" } } })).toBe("group");
  expect(isReadOnly({ type: "string", "x-ui-widget": "из-будущего" })).toBe(true);
  expect(isReadOnly({ type: "object" })).toBe(true);
});

test("задаётся при создании — потом только чтение", () => {
  expect(isReadOnly({ type: "string", "x-immutable": true })).toBe(true);
  expect(isReadOnly({ type: "string", "x-immutable": true }, true)).toBe(false);
});

test("порядок полей, вкладки, скрытые", () => {
  const list = entries({
    properties: {
      b: { type: "string" },
      a: { type: "string", "x-ui-order": 2, "x-ui-tab": { text: "Сеть" } },
      c: { type: "string", "x-ui-order": 1 },
      h: { type: "string", "x-hidden": true },
    },
  });
  expect(list.map(([n]) => n)).toEqual(["c", "a", "b"]);
  expect(tabsOf(list).map((t) => [t.id, t.groups[0]?.fields.map(([n]) => n)])).toEqual([
    ["gen", ["c", "b"]],
    ["sf1", ["a"]],
  ]);
});

test("умолчания: без секретов и полей сервера", () => {
  expect(
    defaults({
      properties: { a: { default: 1 }, b: { default: 2, readOnly: true }, c: { default: "x", writeOnly: true } },
    }),
  ).toEqual({ a: 1 });
});

test("слова скрытого поля — из любой условной части, и вложенной; без подписи — ничего", () => {
  const label = (text: string) => ({ "x-label": { key: "k", text } });
  const schema = {
    properties: { view: { type: "string", "x-hidden": true }, mode: { type: "string", ...label("Режим") } },
    allOf: [
      { if: {}, then: { properties: { view: { "x-hidden": true } } } },
      { if: {}, then: { allOf: [{ if: {}, else: { properties: { view: label("Вид") } } }] } },
    ],
  };
  expect(namedField(schema, "view")?.["x-label"]?.text).toBe("Вид");
  expect(namedField(schema, "mode")?.["x-label"]?.text).toBe("Режим");
  expect(namedField(schema, "нет")).toBeUndefined();
});
