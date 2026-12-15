import { outcome, wilson } from "./forecast";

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
  if (need || !judged) return { need, split: null };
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
