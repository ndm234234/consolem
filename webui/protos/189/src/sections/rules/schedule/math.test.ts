import { describe, expect, test } from "vitest";
import type { DayGroup } from "../../../core/api/gen/contract.schemas";
import { blankSchedule } from "../../../core/schedules";
import {
  byDate,
  cut,
  cycleDay,
  daySpans,
  groupRuleHits,
  isActive,
  nextDays,
  resizeCycle,
  scheduleError,
  union,
} from "./math";

const day = (text: string) => new Date(`${text}T12:00:00`);
const base = blankSchedule("Рабочие дни", day("2026-12-08"));

describe("день расписания", () => {
  test("по дням недели", () => {
    expect(daySpans(base, [], day("2026-12-08"))).toEqual([[480, 1200]]);
    expect(daySpans(base, [], day("2026-12-12"))).toEqual([]);
    expect(isActive(base, [], day("2026-12-08"))).toBe(true);
  });
  test("интервал через полночь переходит на завтра", () => {
    const night = { ...base, week: base.week.map(() => [["20:00", "08:00"]]) };
    expect(daySpans(night, [], day("2026-12-08"))).toEqual([
      [0, 480],
      [1200, 1440],
    ]);
  });
  test("особый день сильнее недели, первый из списка — главный", () => {
    const groups: DayGroup[] = [
      {
        id: "g",
        name: "",
        version: "1",
        rules: [{ type: "range", from: "2020-12-08", to: "2020-12-08", yearly: true }],
      },
    ];
    const s = { ...base, overrides: [{ dayGroupId: "g", mode: "full" as const }] };
    expect(daySpans(s, groups, day("2026-12-08"))).toEqual([[0, 1440]]);
    expect(daySpans(s, groups, day("2026-12-09"))).toEqual([[480, 1200]]);
  });
  test("вне срока действия", () => {
    expect(daySpans({ ...base, valid: { from: "2027-01-01", to: "" } }, [], day("2026-12-08"))).toEqual([]);
  });
  test("цикл смен", () => {
    expect(cycleDay({ length: 4, start: "2026-12-01", days: [] }, day("2026-12-08"))).toBe(3);
    expect(cycleDay({ length: 4, start: "2026-12-10", days: [] }, day("2026-12-08"))).toBe(2);
    expect(resizeCycle(base.cycle, 6).days).toHaveLength(6);
  });
  test("солнце в Лондоне 21 июня: от рассвета около 3:43 до заката около 20:21 (UTC)", () => {
    const [first] = daySpans(
      { ...base, kind: "astro", astro: { ...base.astro, window: "day" } },
      [],
      day("2026-06-21"),
    );
    expect(first?.[0]).toBeGreaterThan(215);
    expect(first?.[0]).toBeLessThan(235);
    expect(first?.[1]).toBeGreaterThan(1210);
    expect(first?.[1]).toBeLessThan(1235);
  });
});

test("последний четверг месяца и ближайшие дни", () => {
  const rule = { type: "ord" as const, nth: "last", dow: 4 };
  expect(groupRuleHits(rule, day("2026-12-31"))).toBe(true);
  expect(groupRuleHits(rule, day("2026-12-24"))).toBe(false);
  expect(nextDays({ rules: [rule] }, 2, day("2026-12-08"))).toHaveLength(2);
});

test("сложить и вырезать интервалы", () => {
  expect(
    union([
      [60, 120],
      [0, 60],
      [300, 360],
    ]),
  ).toEqual([
    [0, 120],
    [300, 360],
  ]);
  expect(cut([[0, 100]], [20, 40])).toEqual([
    [0, 20],
    [40, 100],
  ]);
});

test("отдельные даты — по порядку, пустая первой", () => {
  const at = (date: string) => ({ date, intervals: [] });
  const dates = [at("2027-11-14"), at("2026-11-02"), at("")];
  expect(byDate(dates).map((d) => d.date)).toEqual(["", "2026-11-02", "2027-11-14"]);
});

test("почему нельзя сохранить", () => {
  expect(scheduleError(base)).toBeNull();
  expect(scheduleError({ ...base, name: " " })).toBe("name");
  expect(scheduleError({ ...base, week: [[["", "10:00"]]] })).toBe("interval");
  expect(scheduleError({ ...base, valid: { from: "2026-02-01", to: "2026-01-01" } })).toBe("valid");
});
