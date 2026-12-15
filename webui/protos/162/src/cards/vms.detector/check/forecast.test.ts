import { expect, test } from "vitest";
import { forecast, isRough, outcome, wilson } from "./forecast";

test("ложных в сутки: доля «нет» от всех сработок прогона, а не только размеченных", () => {
  // 200 сработок за сутки, размечено 50, ложных 10 — около 40 в сутки, а не 10
  const f = forecast({ yes: 40, no: 10 }, 200, 86_400);
  expect(f?.perDay).toBeCloseTo(40);
  expect(f?.right).toBeCloseTo(0.8);
  expect(f && f.low < 40 && f.high > 40).toBe(true);
});
test("прогон короче суток пересчитан на сутки", () => {
  expect(forecast({ yes: 5, no: 5 }, 10, 21_600)?.perDay).toBeCloseTo(20);
});
test("отметок нет или ничего не просмотрено — прогноза нет", () => {
  expect(forecast({ yes: 0, no: 0 }, 10, 100)).toBeNull();
  expect(forecast({ yes: 1, no: 0 }, 10, 0)).toBeNull();
});
test("границы доли: 10 из 50 — от 11 до 33 %; ноль ложных — верхняя граница не ноль", () => {
  expect(wilson(10, 50).low).toBeCloseTo(0.112, 2);
  expect(wilson(10, 50).high).toBeCloseTo(0.33, 2);
  expect(wilson(0, 50).low).toBe(0);
  expect(wilson(0, 50).high).toBeCloseTo(0.071, 2);
});
test("прогноз — с десяти «да» и «нет»; мало сработок — когда отмечены все", () => {
  const day = { hits: 144, coveredSec: 86_400 };
  expect(outcome({ yes: 7, no: 2, skip: 5 }, 50, day)).toEqual({ forecast: null, need: 1 });
  expect(outcome({ yes: 8, no: 2, skip: 0 }, 50, day).forecast?.rightPerDay).toBeCloseTo(115.2);
  expect(outcome({ yes: 2, no: 1, skip: 1 }, 4, { hits: 4, coveredSec: 86_400 }).forecast?.perDay).toBeCloseTo(4 / 3);
  // Все пропущены — судить не по чему, хватит одной
  expect(outcome({ yes: 0, no: 0, skip: 4 }, 4, day)).toEqual({ forecast: null, need: 1 });
  // Пропущенные не ждём: осталась одна
  expect(outcome({ yes: 1, no: 0, skip: 2 }, 4, day)).toEqual({ forecast: null, need: 1 });
});
test("прогноз грубый: мало записи или не досмотрели до суток", () => {
  expect(isRough({ coveredSec: 5 * 3600, state: "done" })).toBe(true);
  expect(isRough({ coveredSec: 20 * 3600, state: "done" })).toBe(false);
  expect(isRough({ coveredSec: 20 * 3600, state: "cancelled" })).toBe(true);
  expect(isRough({ coveredSec: 20 * 3600, state: "done", stopReason: "max_events" })).toBe(true);
  expect(isRough({ coveredSec: 30 * 3600, state: "done", stopReason: "max_events" })).toBe(false);
});
