import { expect, test } from "vitest";
import { lot, split, tallyOf } from "./pair";

const rowOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));
/** Отмечено начало очереди: нужные, лишние, «не знаю». */
function tally(found: number, yes: number, no: number, skip = 0) {
  const verdicts = [
    ...Array<"yes">(yes).fill("yes"),
    ...Array<"no">(no).fill("no"),
    ...Array<"skip">(skip).fill("skip"),
  ];
  return tallyOf(rowOf(found), new Map(verdicts.map((verdict, i) => [String(i), { verdict }])));
}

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
test("в счёте — начало очереди: отметки прошлой пробы не дают итога, пока о новых сработках не спросили", () => {
  const queue = rowOf(30);
  // Прежняя проба отметила каждую вторую
  const old = new Map(queue.filter((_, i) => i % 2 === 0).map((x) => [x.id, { verdict: "no" as const }]));
  expect(tallyOf(queue, old)).toEqual({ found: 30, yes: 0, no: 1, skip: 0, aside: 14, ask: 5 });
  // Не девять: каждая вторая уже отмечена
  expect(split(tallyOf(queue, old))).toEqual({ need: 5, split: null });
  // Спросили о пяти пропущенных — очередь сплошная до десятой
  const more = new Map<string, { verdict: "yes" | "no" }>([
    ...old,
    ...[1, 3, 5, 7, 9].map((i) => [String(i), { verdict: "yes" as const }] as const),
  ]);
  expect(split(tallyOf(queue, more))).toMatchObject({ need: 0 });
  expect(tallyOf(queue, more)).toMatchObject({ yes: 5, no: 6, aside: 9 });
});
test("отмечены все — в счёте все", () => {
  const queue = [{ id: "a" }, { id: "b" }];
  const marks = new Map([
    ["a", { verdict: "skip" as const }],
    ["b", { verdict: "yes" as const }],
  ]);
  expect(tallyOf(queue, marks)).toEqual({ found: 2, yes: 1, no: 0, skip: 1, aside: 0, ask: 0 });
});
