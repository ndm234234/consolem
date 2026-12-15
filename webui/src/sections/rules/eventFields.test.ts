import { expect, test } from "vitest";
import { phraseOf, wordsOf } from "../../form/rules/contains";
import type { EventOption } from "./catalog";
import { boundsOf, eventFields, putField, rangeError, sampleMatch, withBound } from "./eventFields";

const option = (key: string, params: object): EventOption => ({
  key,
  event: { id: key, label: { key, text: key }, params } as EventOption["event"],
  labels: [{ key, text: key }],
  kinds: ["server"],
  group: { key: "g", text: "g" },
});
const PERCENT = { type: "integer", minimum: 0, maximum: 100 };
const load = option("load.high", {
  properties: { metric: { enum: ["cpu", "disk"] }, percent: PERCENT, trend: { enum: ["up", "down", "leave"] } },
  allOf: [
    {
      if: { properties: { metric: { const: "disk" } }, required: ["metric"] },
      then: { properties: { disk: { type: "string" } } },
    },
  ],
});
const percent = (match: object) => {
  const f = eventFields(load, { ...match }).find((x) => x.name === "percent");
  if (!f) throw new Error("нет поля");
  return f;
};

test("вид поля — из схемы", () => {
  const o = option("x", {
    properties: {
      b: { type: "boolean" },
      n: { type: "integer", "x-ui-widget": "number" },
      r: { type: "number" },
      s: { type: "string", "x-ui-widget": "schedule" },
      t: { type: "string" },
      d: { type: "string", format: "date-time" },
      u: { type: "string", "x-ref": { kinds: ["archive"] } },
    },
  });
  expect(eventFields(o, {}).map((f) => f.type)).toEqual(["bool", "num", "range", "sched", "text", "other", "other"]);
});

test("поле ветки видно, пока условие выполнено, и уходит вместе со значением", () => {
  expect(eventFields(load, { metric: "disk" }).map((f) => f.name)).toContain("disk");
  expect(putField(load, { metric: "disk", disk: "C:" }, "metric", "cpu")).toEqual({ metric: "cpu" });
});

test("нагрузка: границы по тренду, смена тренда", () => {
  const leave = { trend: "leave" };
  expect(boundsOf(percent({}), {})).toEqual(["min"]);
  expect(boundsOf(percent({}), { trend: "down" })).toEqual(["max"]);
  expect(withBound(percent(leave), { ...leave, percent: { min: 20, outside: true } }, "max", 80)).toEqual({
    min: 20,
    max: 80,
    outside: true,
  });
  expect(putField(load, { percent: { min: 20 } }, "trend", "down")).toEqual({ trend: "down", percent: { max: 20 } });
  expect(putField(load, { percent: { min: 20 } }, "trend", "leave")).toEqual(leave);
  expect(putField(load, { ...leave, percent: { min: 20, outside: true } }, "trend", "up")).toEqual({ trend: "up" });
});

test("ошибка границ", () => {
  expect(rangeError(percent({}), { percent: { min: 150 } })).toBe("between");
  expect(rangeError(percent({}), { percent: { min: 80, max: 20 } })).toBe("order");
  expect(rangeError(percent({}), { percent: { min: 80, max: 20, outside: true }, trend: "leave" })).toBe("orderOut");
  expect(rangeError(percent({}), { percent: { min: 20 } })).toBeNull();
});

test("значение пробного запуска", () => {
  expect(sampleMatch(load, { metric: "cpu", percent: { min: 18, max: 19 } })).toEqual({ metric: "cpu", percent: 19 });
  expect(sampleMatch(load, { trend: "leave", percent: { min: 20, max: 80, outside: true } })["percent"]).toBe(81);
  expect(sampleMatch(load, { percent: { min: 80 } })).toEqual({ percent: 80 });
});

test("«содержит»: правка другого поля фразу не стирает, пробному запуску — её слова", () => {
  const o = option("plate.list", { properties: { make: { type: "string" }, n: { type: "integer" } } });
  const make = { contains: ["Лада", "Веста"] };
  expect(putField(o, { make }, "n", 5)).toEqual({ make, n: 5 });
  expect(sampleMatch(o, { make })).toEqual({ make: "Лада Веста" });
  expect(sampleMatch(o, { make: { contains: [" Лада "] } })).toEqual({ make: "Лада" });
  expect(sampleMatch(o, { make: { contains: ["{Лада}", " Веста "] } })).toEqual({ make: "{Лада} Веста" });
  // Строка 0.73.0 снята в 0.75.0: слов нет
  expect(sampleMatch(o, { make: { contains: "{Лада} {Веста}" } })).toEqual({});
});

test("«Текст содержит»: фраза ↔ слова, поле строки текста — своё", () => {
  expect(wordsOf("{ОТМЕНА} {СКИДКА}")).toEqual(["ОТМЕНА", "СКИДКА"]);
  expect(wordsOf("  итого к оплате ")).toEqual(["итого к оплате"]);
  expect(wordsOf("чек {отмена}")).toEqual(["чек", "отмена"]);
  expect(wordsOf("{ }")).toEqual([]);
  expect(phraseOf(["итого к оплате"])).toBe("итого к оплате");
  expect(phraseOf(["чек", "отмена"])).toBe("{чек} {отмена}");
  const text = option("text", { properties: { word: { type: "string" }, line: { type: "string" } } });
  expect(eventFields(text, {}).map((f) => [f.name, f.type])).toEqual([
    ["line", "contains"],
    ["word", "other"],
  ]);
});
