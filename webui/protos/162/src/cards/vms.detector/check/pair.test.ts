import { expect, test } from "vitest";
import { lot, split } from "./pair";

const tally = (found: number, yes: number, no: number, skip = 0) => ({ found, yes, no, skip });

test("доля ответов переходит на всю группу, границы шире самой оценки", () => {
  const { need, split: s } = split(tally(72, 3, 7));
  expect(need).toBe(0);
  expect([s?.no.value, s?.yes.value]).toEqual([50, 22]);
  expect(s && s.no.low < 50 && s.no.high > 50).toBe(true);
  expect(s && s.no.low >= 7 && s.no.high <= 72 - 3).toBe(true);
});
test("до десяти ответов итога нет; «Не знаю» — не ответ", () => {
  expect(split(tally(72, 5, 4))).toEqual({ need: 1, split: null });
  expect(split(tally(72, 5, 4, 20))).toEqual({ need: 1, split: null });
});
test("сработок меньше десяти — нужны все, и гадать не о чем", () => {
  expect(split(tally(4, 1, 2)).need).toBe(1);
  expect(split(tally(4, 1, 3)).split).toEqual({
    yes: { value: 1, low: 1, high: 1 },
    no: { value: 3, low: 3, high: 3 },
  });
});
test("пустая группа ответа не ждёт", () => {
  expect(split(tally(0, 0, 0))).toEqual({ need: 0, split: null });
});
test("жребий: порядок один и тот же и не идёт по времени", () => {
  const times = Array.from({ length: 24 }, (_, i) => `2026-12-14T${String(i).padStart(2, "0")}:00:00Z`);
  const order = times.toSorted((a, b) => lot(a) - lot(b));
  expect(order).toEqual(times.toReversed().toSorted((a, b) => lot(a) - lot(b)));
  expect(order).not.toEqual(times);
  // Первые отметки — не только о первой половине суток
  expect(order.slice(0, 10).some((x) => times.indexOf(x) >= 12)).toBe(true);
});
