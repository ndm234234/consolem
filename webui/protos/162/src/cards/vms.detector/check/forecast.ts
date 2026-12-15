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
  /** Верных в сутки */
  rightPerDay: number;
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
  return {
    right: yes / judged,
    rightPerDay: (yes / judged) * daily,
    perDay: (no / judged) * daily,
    low: low * daily,
    high: high * daily,
  };
}

/** Прогноз прогона или сколько отметок до него не хватает. total — сколько сработок в выборке. */
export function outcome(
  { yes, no, skip }: Marks & { skip: number },
  total: number,
  pass: { hits: number; coveredSec: number },
): { forecast: Forecast | null; need: number } {
  const judged = yes + no;
  // Мало сработок — ждать десяти нельзя: хватит всех
  const left = total - judged - skip;
  const enough = judged > 0 && (judged >= ENOUGH || left <= 0);
  // Все пропущены — хватит одной, которую рассудят
  const need = enough ? 0 : Math.max(1, Math.min(ENOUGH - judged, left));
  return { forecast: enough ? forecast({ yes, no }, pass.hits, pass.coveredSec) : null, need };
}

/** Десятые нужны только там, где целое скрыло бы всё число. */
export const round = (n: number) => (n >= 1 || n === 0 ? Math.round(n) : Math.round(n * 10) / 10);

const HOUR = 3600;
interface Seen {
  coveredSec: number;
  state: string;
  stopReason?: string | null;
}
/** Прогноз на сутки грубый: записи мало или сервер не досмотрел до полных суток. */
export const isRough = ({ coveredSec, state, stopReason }: Seen) =>
  coveredSec < 6 * HOUR || (coveredSec < DAY && (state === "cancelled" || stopReason === "max_events"));
