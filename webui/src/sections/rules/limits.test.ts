import { expect, test } from "vitest";
import { limitError } from "./limits";

const range = { type: "integer", minimum: 0, maximum: 3600 };

test("пределы включаются в допустимые значения", () => {
  for (const ok of [0, 3600, "3600"]) expect(limitError(range, ok)).toBe(null);
  for (const bad of [-1, 3601, "3601", "час"]) expect(limitError(range, bad)).toBe("between");
});
test("предел с одной стороны", () => {
  expect(limitError({ type: "integer", minimum: 1 }, 0)).toBe("least");
  expect(limitError({ type: ["number", "null"], maximum: 5 }, 6)).toBe("most");
  expect(limitError({ type: "integer" }, 1e9)).toBe(null);
});
test("целое поле: дробное — ошибка, вне предела важнее", () => {
  expect(limitError(range, 1.5)).toBe("whole");
  expect(limitError({ type: "integer" }, 1.5)).toBe("whole");
  expect(limitError(range, 3600.5)).toBe("between");
  expect(limitError({ type: "number", minimum: 0 }, 1.5)).toBe(null);
});
test("пустое поле и не число по схеме — не ошибка предела", () => {
  for (const blank of [undefined, null, "", " "]) expect(limitError(range, blank)).toBe(null);
  expect(limitError({ type: "string", maximum: 1 }, "5")).toBe(null);
  expect(limitError(undefined, 5)).toBe(null);
});
