import type { RuleContent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";

export type RunAt = NonNullable<RuleContent["runAt"]>;

const DAY = 86_400;
/** Самый длинный интервал правила: 7 дней */
export const INTERVAL_MAX = 7 * DAY;

/** Интервал правила в секундах: у правила он записан в минутах или в секундах */
export const intervalSec = (at: RunAt | null | undefined): number | undefined =>
  at?.everySec ?? (at?.everyMin === undefined ? undefined : at.everyMin * 60);

/**
 * Запуск с этим интервалом; null — без него. Целые минуты пишем в минутах: их понимает и прежняя система. Дольше суток —
 * в секундах: минуты такой интервал каждый день начинают заново.
 */
export function withInterval(at: RunAt, sec: number | null, inSeconds: boolean): RunAt {
  const { days, time, randomShift } = at;
  if (sec === null) return { days, time };
  const whole = sec > 0 && sec % 60 === 0 && (sec <= DAY || !inSeconds);
  return { days, time, ...(whole ? { everyMin: sec / 60 } : { everySec: sec }), ...(randomShift && { randomShift }) };
}
/**
 * Интервал не задан или в пределе. Другой сервер не примет и у выключенного правила. Секунды система без `everySec` не
 * понимает: там интервал — целые минуты.
 */
export function fitsInterval(at: RunAt | null | undefined, inSeconds: boolean) {
  const sec = intervalSec(at);
  if (sec === undefined) return true;
  return Number.isInteger(sec) && sec >= 1 && sec <= INTERVAL_MAX && (inSeconds || at?.everySec === undefined);
}
/** Круглосуточно, каждый день */
export const isAllDay = (at: RunAt) => at.days.length === 7 && at.time === "00:00";
/** Каждые сутки отсчёт начинается заново. Интервал в минутах — всегда, в секундах — не длиннее суток */
export const restartsDaily = (at: RunAt) => at.everySec === undefined || at.everySec <= DAY;

const two = (n: number) => String(n).padStart(2, "0");
/** 90 → «00:01:30». Часов бывает больше суток: «168:00:00» */
export const hms = (sec: number) =>
  `${two(Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(Math.floor(sec) % 60)}`;
/** «00:01:30», «1:30» и «90» — полторы минуты; null — не время */
export function parseHms(text: string): number | null {
  const typed = text.trim();
  if (/^\d{1,6}$/.test(typed)) return Number(typed);
  if (!/^\d{1,3}(:[0-5]?\d){1,2}$/.test(typed)) return null;
  return typed.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

/** Время словами: «30 с», «5 мин», «1 ч»; не круглое — «00:01:30» */
export function useSpan() {
  const t = useT();
  return (sec: number): string => {
    if (sec < 60) return t("rules.span.sec", { n: sec });
    if (sec % 60) return hms(sec);
    if (sec < 3600) return t("rules.span.min", { n: sec / 60 });
    if (sec % 3600) return hms(sec);
    return sec % DAY ? t("rules.span.hour", { n: sec / 3600 }) : t("rules.span.day", { n: sec / DAY });
  };
}
