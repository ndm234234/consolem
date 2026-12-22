import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { meQuery } from "../../core/kinds/queries";
import { useJournal } from "./state";

const DAY = 86_400_000;
const time = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" } as const;

/** Время событий — в часовом поясе системы. */
export function useTime() {
  const t = useT();
  const intl = useIntl();
  const timeZone = useQuery(meQuery).data?.timezone ?? "UTC";
  const now = useJournal((s) => s.now);
  const dayOf = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
  const day = (at: number) => {
    const ago = Math.round((Date.parse(dayOf(now)) - Date.parse(dayOf(at))) / DAY);
    if (ago === 0) return t("log.today");
    if (ago === 1) return t("log.yesterday");
    const p = parts(at, { day: "numeric", month: "short" });
    // «нояб.» — «ноя»: столбец узкий
    return `${p("day")} ${p("month").slice(0, 3)}`;
  };
  /** Куски даты: у языка есть свои слова вокруг них («2026 г.»), в журнале их нет */
  const parts = (at: number, format: Intl.DateTimeFormatOptions) => {
    const list = intl.formatDateToParts(at, { timeZone, ...format });
    return (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value ?? "";
  };
  const fullDay = (at: number) => {
    const p = parts(at, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return `${p("weekday")}, ${p("day")} ${p("month")} ${p("year")}`;
  };
  const clock = (at: number) => intl.formatTime(at, { ...time, timeZone });
  const minutes = (at: number) => clock(at).slice(0, 5);
  const offset = (at: number) => utcOffset(at, timeZone);
  const year = new Date(now).getUTCFullYear();
  return {
    clock,
    /** «Сегодня, 22 декабря» — заголовок дня в списке */
    dayTitle: (at: number) => {
      const p = parts(at, { day: "numeric", month: "long" });
      const d = `${p("day")} ${p("month")}`;
      const ago = Math.round((Date.parse(dayOf(now)) - Date.parse(dayOf(at))) / DAY);
      return ago === 0 ? t("log.day.today", { d }) : ago === 1 ? t("log.day.yesterday", { d }) : d;
    },
    /** «вчера 22:49:36» */
    short: (at: number) => `${day(at)} ${clock(at)}`,
    minutes: (at: number) => `${day(at)} ${minutes(at)}`,
    full: (at: number) => `${fullDay(at)}, ${clock(at)} (${offset(at)})`,
    span: (from: number, to: number) =>
      dayOf(from) === dayOf(to - 1)
        ? `${day(from)} ${minutes(from)}–${minutes(to)}`
        : `${day(from)} ${minutes(from)} – ${day(to)} ${minutes(to)}`,
    /** Со смещением пояса системы */
    iso: (at: number) =>
      new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" })
        .format(at)
        .replace(" ", "T") + offset(at).slice(3),
    timeZone,
    offset: offset(now),
    // С переходом на летнее время смещение у записей разное: вместо него имя пояса
    zone: offset(Date.UTC(year, 0, 15)) === offset(Date.UTC(year, 6, 15)) ? offset(now) : timeZone,
  };
}

function utcOffset(at: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at);
  const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  return `UTC${name.replace("GMT", "") || "+00:00"}`;
}

export const eventTime = (e: { at: string; occurredAt?: string }) => Date.parse(e.occurredAt ?? e.at);
