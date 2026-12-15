/** Границы доли по Уилсону, 95 %: на малой выборке честнее, чем «± корень». */
const Z = 1.96;
export function wilson(k: number, n: number): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = Z * Z;
  const mid = p + z2 / (2 * n);
  const half = Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  const by = 1 + z2 / n;
  return { low: k === 0 ? 0 : (mid - half) / by, high: k === n ? 1 : (mid + half) / by };
}

const DAY = 86_400;
/** С какого числа отметок «да» и «нет» показывать прогноз: раньше разброс больше самого числа. */
export const ENOUGH = 10;

export interface Forecast {
  /** Доля верных среди «да» и «нет» */
  right: number;
  /** Ложных в сутки и границы */
  perDay: number;
  low: number;
  high: number;
}
interface Marks {
  yes: number;
  no: number;
}
/** «Пропустить» в счёт не идёт. null — считать не из чего. */
export function forecast({ yes, no }: Marks, hits: number, coveredSec: number): Forecast | null {
  const judged = yes + no;
  if (!judged || !coveredSec) return null;
  const daily = (hits / coveredSec) * DAY;
  const { low, high } = wilson(no, judged);
  return { right: yes / judged, perDay: (no / judged) * daily, low: low * daily, high: high * daily };
}
