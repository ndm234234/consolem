import { ENOUGH, outcome, wilson } from "./forecast";

/** Что станет со сработкой: новые настройки её уберут, добавят или найдут тоже. */
export type Group = "gone" | "added" | "kept";
/** Отмечают только то, что изменится: общие сработки ответа не меняют. */
export const CHANGES = ["gone", "added"] as const;
export type ChangeKind = (typeof CHANGES)[number];

export interface Tally {
  found: number;
  /** Нужные */
  yes: number;
  /** Лишние */
  no: number;
  skip: number;
  /** Отмечены вне очереди: в счёт пойдут, когда до них дойдёт жребий */
  aside: number;
  /** Сколько ещё спросить, пока в счёте не станет десяти ответов: прежние отметки войдут по пути */
  ask: number;
}

/** Отметки группы. В счёт — только начало очереди до первой неотмеченной: это случайная выборка. Отметки прошлых
 * проверок и отметки на выбор человека случайными не бывают. */
export function tallyOf(
  queue: readonly { id: string }[],
  marks: ReadonlyMap<string, { verdict: "yes" | "no" | "skip" }>,
): Tally {
  const gap = queue.findIndex((x) => !marks.has(x.id));
  const run = gap < 0 ? queue : queue.slice(0, gap);
  const tally: Tally = { found: queue.length, yes: 0, no: 0, skip: 0, aside: 0, ask: 0 };
  for (const { id } of run) {
    const own = marks.get(id);
    if (own) tally[own.verdict]++;
  }
  tally.aside = queue.filter((x) => marks.has(x.id)).length - run.length;
  let judged = 0;
  for (const { id } of queue) {
    if (judged >= ENOUGH) break;
    const own = marks.get(id);
    if (!own) tally.ask++;
    if (own?.verdict !== "skip") judged++;
  }
  return tally;
}

/** Постоянный случайный порядок: у всех инженеров очередь одна. FNV-1a */
export function lot(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Соседние моменты отличаются последней цифрой: перемешать старшие биты
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Сколько таких среди всех сработок группы: оценка по отмеченным и её границы. */
export interface Share {
  value: number;
  low: number;
  high: number;
}
export interface Split {
  yes: Share;
  no: Share;
}
/** Сколько отметок не хватает группе до ответа; хватает — сколько в ней нужных и лишних. */
export function split(tally: Tally): { need: number; split: Split | null } {
  if (!tally.found) return { need: 0, split: null };
  const { need } = outcome(tally, tally.found, { hits: tally.found, coveredSec: 1 });
  const judged = tally.yes + tally.no;
  // Осталось спросить меньше, чем не хватает в счёте. Все пропущены — хватит одной
  if (need || !judged) return { need: Math.max(1, tally.ask), split: null };
  const of = (n: number): Share => {
    // Отмечены все — гадать не о чем
    if (judged === tally.found) return { value: n, low: n, high: n };
    const { low, high } = wilson(n, judged);
    // Меньше отмеченных не бывает, как и больше, чем осталось
    const rest = tally.found - judged + n;
    return {
      value: Math.round((n / judged) * tally.found),
      low: Math.max(n, Math.round(low * tally.found)),
      high: Math.min(rest, Math.round(high * tally.found)),
    };
  };
  return { need, split: { yes: of(tally.yes), no: of(tally.no) } };
}
