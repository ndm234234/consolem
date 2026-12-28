import { describe, expect, test } from "vitest";
import type { RuleAfter, RuleStep, RuleTrigger, RuleWaitEvent } from "../../core/api/gen/contract.schemas";
import { allSteps, branchesOf, depthOfStep, hasBranches } from "./model";
import { fitsWait, isWaiting, NO_EVENT, stepEvents, withEvents, withNoLimit } from "./waits";

const on = (event: string): RuleTrigger => ({ source: "unit", event, target: null, match: {} });
const wait: RuleStep = { control: "wait", sec: 5 };
const after: RuleAfter = { control: "after", sec: 90 };
const event: RuleWaitEvent = { control: "waitEvent", event: on("a"), sec: 30, yes: [], no: [] };

describe("события ожидания", () => {
  test("первое — в event, остальные — в moreEvents; одно — без moreEvents", () => {
    const three = withEvents(event, [on("a"), on("b"), on("c")]);
    expect(three).toEqual({ ...event, moreEvents: [on("b"), on("c")] });
    expect(stepEvents(three).map((x) => x.event)).toEqual(["a", "b", "c"]);
    expect(withEvents(three, [on("c")])).toEqual({ ...event, event: on("c") });
  });
  test("убрали все — событие не выбрано", () => expect(withEvents(event, [])).toEqual({ ...event, event: NO_EVENT }));
});

describe("ожидание без ограничения", () => {
  test("срок в пределе остаётся, вторая ветка пустеет", () => {
    expect(withNoLimit(after, true)).toEqual({ ...after, noLimit: true });
    expect(withNoLimit({ ...after, yes: [wait], no: [wait] }, true)).toEqual({
      ...after,
      noLimit: true,
      yes: [wait],
      no: [],
    });
  });
  test("срок вне предела сервер не примет и здесь: вместо него — минута", () => {
    for (const sec of [0, 3601, 1.5]) expect(withNoLimit({ ...after, sec }, true).sec).toBe(60);
    expect([1, 3600].every(fitsWait)).toBe(true);
  });
  test("выключили — поля нет", () => expect(withNoLimit({ ...after, noLimit: true }, false)).toEqual(after));
});

describe("ветки «Дождаться конца»", () => {
  const forked: RuleAfter = { ...after, yes: [wait], no: [] };
  test("без веток — простой шаг, с ветками — их шаги видны всем", () => {
    expect(hasBranches(after)).toBe(false);
    expect(branchesOf(after)).toEqual([]);
    expect(branchesOf(forked)).toEqual([
      ["yes", [wait]],
      ["no", []],
    ]);
    expect(allSteps([forked])).toEqual([forked, wait]);
    // Сервер прислал одну ветку
    expect(branchesOf({ ...after, no: [wait] })).toEqual([
      ["yes", []],
      ["no", [wait]],
    ]);
  });
  test("без ограничения ветка одна; шаги, которые лежат во второй, не прячем", () => {
    expect(branchesOf({ ...forked, noLimit: true }).map(([key]) => key)).toEqual(["yes"]);
    expect(branchesOf({ ...forked, noLimit: true, no: [wait] }).map(([key]) => key)).toEqual(["yes", "no"]);
  });
  test("глубина шага", () => {
    const outer: RuleAfter = { ...after, yes: [forked], no: [] };
    expect([outer, forked, wait].map((s) => depthOfStep([outer], s))).toEqual([0, 1, 2]);
    expect(depthOfStep([after], wait)).toBeNull();
  });
});

test("ждут время, событие, ответ и конец шага", () => {
  expect([wait, after, event].every(isWaiting)).toBe(true);
  expect(isWaiting({ control: "abort" })).toBe(false);
});
