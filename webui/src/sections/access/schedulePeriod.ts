import type { Catalog } from "./model";

/** Промежуток синхронизации, минуты: пределы Catalog.schedule.periodMinutes из контракта. */
export const PERIOD = { min: 10, max: 10_080, usual: 60 };
const HOUR = 60;
const DAY = 24 * HOUR;

export interface Parts {
  d: string;
  h: string;
  m: string;
}
export const partsOf = (minutes: number) => ({
  d: Math.floor(minutes / DAY),
  h: Math.floor((minutes % DAY) / HOUR),
  m: minutes % HOUR,
});
export const typedOf = (minutes: number): Parts => {
  const { d, h, m } = partsOf(minutes);
  return { d: String(d), h: String(h), m: String(m) };
};
/** Минуты из полей; null — не число или вне пределов. Пустое поле — ноль. */
export function minutesOf({ d, h, m }: Parts): number | null {
  const all = [d, h, m].map((x) => x.trim() || "0");
  if (all.some((x) => !/^\d{1,5}$/.test(x))) return null;
  const [days = 0, hours = 0, minutes = 0] = all.map(Number);
  const sum = days * DAY + hours * HOUR + minutes;
  return sum >= PERIOD.min && sum <= PERIOD.max ? sum : null;
}

const DAY_MS = DAY * 60_000;
/** Ближайший запуск по расписанию, по часам его пояса: «2026-12-09T03:00»; выключено — null. */
export function nextRun(
  { every, at, days, tz, enabled = true, periodMinutes }: Catalog["schedule"],
  now: Date,
): string | null {
  if (!enabled) return null;
  if (periodMinutes) return new Date(now.getTime() + periodMinutes * 60_000).toISOString();
  const clock = (time: number) => new Date(time).toLocaleString("sv-SE", { timeZone: tz }).replace(" ", "T");
  for (let i = 0; i <= 7; i++) {
    const day = clock(now.getTime() + i * DAY_MS).slice(0, 10);
    const weekday = new Date(day).getUTCDay() || 7;
    const run = `${day}T${at}`;
    if ((every === "day" || days.includes(weekday)) && run > clock(now.getTime())) return run;
  }
  return null;
}
