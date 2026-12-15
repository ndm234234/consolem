import { expect, test } from "vitest";
import { CODE, launchFields, launchSchema, minutes, retyped, withOptions, withTitle } from "./launch";

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    subject: { type: "string", title: "Предмет", maxLength: 100 },
    size: { type: "string", enum: ["малая", "большая"], default: "малая" },
    notes: { type: "array", items: { type: "string" } },
    extra: { type: "object" },
  },
  required: ["subject"],
};

test("поля запуска: тип, «обязательное» и значения — из схемы; незнакомый тип — null", () => {
  expect(launchFields(schema).map((f) => [f.code, f.type, f.required, f.options])).toEqual([
    ["subject", "string", true, []],
    ["size", "choice", false, ["малая", "большая"]],
    ["notes", "lines", false, []],
    ["extra", null, false, []],
  ]);
  expect(launchFields(null)).toEqual([]);
});

test("схема из тех же полей — та же: чужого консоль не теряет", () => {
  expect(launchSchema(schema, launchFields(schema))).toEqual(schema);
});

test("обязательных нет — нет и required", () => {
  const fields = launchFields(schema).map((f) => ({ ...f, required: false }));
  expect(launchSchema(schema, fields)).not.toHaveProperty("required");
  expect(launchSchema(undefined, [])).toEqual({ type: "object", properties: {} });
});

test("другой тип: название остаётся, пределы прежнего типа — нет", () => {
  expect(retyped(schema.properties.subject, "integer")).toEqual({ type: "integer", title: "Предмет" });
  expect(retyped(schema.properties.subject, "choice")).toEqual({ type: "string", enum: [], title: "Предмет" });
});

test("умолчание, которого в списке больше нет, снимается", () => {
  expect(withOptions(schema.properties.size, ["большая"])).toEqual({ type: "string", enum: ["большая"] });
  expect(withOptions(schema.properties.size, ["малая"])).toHaveProperty("default", "малая");
});

test("стёртое название — без ключа", () => {
  expect(withTitle({ type: "string", title: "А" }, "")).toEqual({ type: "string" });
});

test("код поля и минуты", () => {
  expect(["a_1", "_x", "1a", "имя", "a-b", ""].map((x) => CODE.test(x))).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(minutes(90)).toBe(1.5);
});
