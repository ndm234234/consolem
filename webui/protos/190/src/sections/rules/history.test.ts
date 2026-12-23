import { expect, test } from "vitest";
import { changedPlace, record, step, type History, type Moment } from "./history";
import { emptyRule } from "./model";

const moment = (name: string, more: object = {}): Moment => ({ content: { ...emptyRule("event", name), ...more } });
const names = (h: History) => ({
  past: h.past.map((m) => m.content.name),
  future: h.future.map((m) => m.content.name),
});

test("единственное изменённое значение — его место, несколько — null", () => {
  expect(changedPlace({ a: [{ b: 1 }] }, { a: [{ b: 2 }] })).toBe(".a.0.b");
  expect(changedPlace({ a: 1, b: 1 }, { a: 2, b: 2 })).toBeNull();
  expect(changedPlace([1], [1, 2])).toBeNull();
});

test("буквы подряд — один шаг; пауза, другое поле и другая страница начинают новый", () => {
  let h = record(null, "r1", moment(""), moment("С"), 0);
  h = record(h, "r1", moment("С"), moment("Си"), 300);
  expect(names(h).past).toEqual([""]);
  h = record(h, "r1", moment("Си"), moment("Сир"), 2000);
  expect(names(h).past).toEqual(["", "Си"]);
  h = record(h, "r1", moment("Сир"), moment("Сир", { ratePerMinute: 9 }), 2100);
  expect(names(h).past).toEqual(["", "Си", "Сир"]);
  expect(names(record(h, "r2", moment("Другое"), moment("Другой"), 2200)).past).toEqual(["Другое"]);
});

test("назад и вперёд; новая правка стирает «Повторить»", () => {
  const h = record(record(null, "r", moment("1"), moment("22"), 0), "r", moment("22"), moment("3"), 5000);
  const back = step(h, moment("3"), "undo");
  expect(back?.moment.content.name).toBe("22");
  expect(back && names(back.history)).toEqual({ past: ["1"], future: ["3"] });
  const again = back && step(back.history, back.moment, "redo");
  expect(again?.moment.content.name).toBe("3");
  expect(back && names(record(back.history, "r", back.moment, moment("4"), 9000))).toEqual({
    past: ["1", "22"],
    future: [],
  });
  expect(step({ option: "r", past: [], future: [] }, moment("1"), "undo")).toBeNull();
  expect(step({ option: "r", past: [], future: [] }, moment("1"), "redo")).toBeNull();
});

test("после отмены буквы того же поля не дописывают прошлый шаг", () => {
  const h = record(null, "r", moment("1"), moment("12"), 0);
  const back = step(h, moment("12"), "undo");
  expect(back && names(record(back.history, "r", moment("1"), moment("13"), 100)).past).toEqual(["1"]);
});

test("помнит последние сто шагов", () => {
  let h: History | null = null;
  for (let i = 0; i < 130; i++) h = record(h, "r", moment(String(i)), moment(String(i + 1)), i * 5000);
  expect(h?.past).toHaveLength(100);
  expect(h?.past.at(-1)?.content.name).toBe("129");
});
