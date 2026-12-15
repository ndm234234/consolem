import { outcome, wilson } from "./forecast";

/** Что станет со сработкой с новыми настройками: пропадёт, появится, останется. */
export const GROUPS = ["gone", "added", "kept"] as const;
export type Group = (typeof GROUPS)[number];

export interface Tally {
  /** Сколько таких сработок на общей записи */
  found: number;
  /** Сколько из них в выборке */
  sample: number;
  yes: number;
  no: number;
  skip: number;
}
export type Tallies = Readonly<Record<Group, Tally>>;

/** Выборка поровну из каждой группы; в группе мало сработок — её места получают другие. */
export function share(found: Readonly<Record<Group, number>>, size: number): Record<Group, number> {
  const out: Record<Group, number> = { gone: 0, added: 0, kept: 0 };
  let left = size;
  const order = GROUPS.toSorted((a, b) => found[a] - found[b]);
  for (const [i, g] of order.entries()) {
    out[g] = Math.min(found[g], Math.ceil(left / (order.length - i)));
    left -= out[g];
  }
  return out;
}

/** Постоянный случайный порядок: у всех инженеров выборка одна. FNV-1a */
export function lot(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Соседние моменты отличаются последней цифрой: перемешать старшие биты
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export interface Range {
  value: number;
  low: number;
  high: number;
}
interface Change {
  was: number;
  now: number;
  /** Станет минус было */
  diff: Range;
}
export interface PairForecast {
  no: Change;
  yes: Change;
}

const DAY = 86_400;
const ZERO: Range = { value: 0, low: 0, high: 0 };
/** Сколько таких ответов в сутки даёт группа. */
function daily(tally: Tally, answer: "yes" | "no", sec: number): Range {
  const judged = tally.yes + tally.no;
  if (!judged) return ZERO;
  const perDay = (tally.found / sec) * DAY;
  const { low, high } = wilson(tally[answer], judged);
  return { value: (tally[answer] / judged) * perDay, low: low * perDay, high: high * perDay };
}
/** a − b с границами: разброс двух независимых оценок складывается по квадратам (метод MOVER). */
function minus(a: Range, b: Range): Range {
  const value = a.value - b.value;
  return {
    value,
    low: value - Math.hypot(a.value - a.low, b.high - b.value),
    high: value + Math.hypot(a.high - a.value, b.value - b.low),
  };
}

/** «Было → станет» в сутки или сколько отметок до прогноза не хватает: их ждёт каждая группа. */
export function pairOutcome(tallies: Tallies, sec: number): { forecast: PairForecast | null; need: number } {
  const need = GROUPS.reduce((sum, g) => {
    const x = tallies[g];
    return x.found ? sum + outcome(x, x.sample, { hits: x.found, coveredSec: sec }).need : sum;
  }, 0);
  if (need || !sec) return { forecast: null, need };
  const change = (answer: "yes" | "no"): Change => {
    const [gone, added, kept] = GROUPS.map((g) => daily(tallies[g], answer, sec)) as [Range, Range, Range];
    return { was: kept.value + gone.value, now: kept.value + added.value, diff: minus(added, gone) };
  };
  return { forecast: { no: change("no"), yes: change("yes") }, need };
}
