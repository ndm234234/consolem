import { expect, test } from "vitest";
import { forecast, wilson } from "./forecast";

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
