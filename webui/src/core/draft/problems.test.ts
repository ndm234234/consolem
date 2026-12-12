import { expect, test } from "vitest";
import { problemOf } from "./problems";

test("ошибка черновика: своих объектов или любая", () => {
  const all = { a: "Начало диапазона больше конца.", b: "Другое" };
  expect(problemOf(all, ["x", "b"])).toBe("Другое");
  expect(problemOf(all, ["x"])).toBeNull();
  expect(problemOf(all)).toBe("Начало диапазона больше конца.");
  expect(problemOf({})).toBeNull();
});
