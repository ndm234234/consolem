import { useIntl } from "react-intl";
import { useWord } from "../../../core/i18n/useWord";
import type { DayGroup, ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useLists } from "../queries";

import { addDays, byDate, DAY_MIN, dateOf, dow as dayOf, hm, iso, minuteOf, type Interval, type Span } from "./math";
import { wallDate, wallMs, wallNow } from "../../../core/zone";

type DayRule = DayGroup["rules"][number];
// Неделя, которая начинается с понедельника и с 1-го числа: нужны только названия
const NAMES = { y: 2024, m: 0 };
const RULES = 3;
const NTH = ["1", "2", "3", "4", "last"] as const;

/** Расписание словами. */
export function useScheduleText() {
  const t = useT();
  const word = useWord();
  const intl = useIntl();
  const { groups } = useLists();

  const dow = (n: number) => word(`rules.dow.${n}`, "");
  const dayName = (n: number) => intl.formatDate(wallMs(new Date(NAMES.y, NAMES.m, n)), { weekday: "long" });
  /** «мая» */
  const monthOf = (n: number) =>
    intl
      .formatDateToParts(wallMs(new Date(NAMES.y, n - 1, 1)), { day: "numeric", month: "long" })
      .find((p) => p.type === "month")?.value ?? "";
  const shortDate = (d: Date) => t("rules.date.short", { d: d.getDate(), m: String(d.getMonth() + 1) });
  const dayDate = (text: string) => intl.formatDate(wallMs(dateOf(text)), { day: "numeric", month: "long" });
  const longDate = (text: string) => {
    if (!text) return "—";
    const parts = intl.formatDateToParts(wallMs(dateOf(text)), { dateStyle: "long" });
    // В русском после года «г.»
    return parts
      .filter((p, i) => i < parts.length - 1 || p.type !== "literal")
      .map((p) => p.value)
      .join("");
  };
  /** Время и, если не сегодня, день */
  const when = (at: Date) => {
    const d = wallDate(at.getTime());
    const now = wallNow();
    const time = hm(minuteOf(d));
    if (iso(d) === iso(now)) return time;
    return iso(d) === iso(addDays(now, 1)) ? t("rules.date.tomorrow", { time }) : `${time} ${shortDate(d)}`;
  };
  const group = (id: string) => groups.find((g) => g.id === id)?.name ?? t("rules.days.gone");
  const interval = ([from = "", to = ""]: Interval) => {
    if (from !== to) return `${from}–${to}`;
    return from === "00:00" ? t("rules.sch.allDay") : t("rules.sch.dayFrom", { from });
  };
  const list = (l: readonly Interval[]) => l.map(interval).join(", ") || t("rules.sch.no");
  const spans = (l: readonly Span[]) =>
    l
      .map(([a, b]) => (b - a >= DAY_MIN ? t("rules.sch.allDay") : `${hm(a)}–${b >= DAY_MIN ? "24:00" : hm(b)}`))
      .join(", ") || t("rules.sch.idle");
  const duration = (min: number) => t("rules.sch.duration", { h: Math.floor(min / 60), m: Math.round(min % 60) });
  const special = (o: ScheduleWrite["overrides"][number]) => {
    if (o.mode === "none") return t("rules.sch.idle");
    if (o.mode === "full") return t("rules.sch.allDay");
    return o.mode === "same" ? t("rules.sch.likeDay", { day: dow(o.dow ?? 1) }) : list(o.intervals ?? []);
  };
  /** «1 января – 8 января, каждый год», «второе воскресенье мая» */
  const dayRule = (r: DayRule): string => {
    if (r.type === "ord") {
      const nth = NTH.find((n) => n === String(r.nth)) ?? "1";
      const day = r.dow ?? 1;
      const month = r.month ? monthOf(r.month) : t("rules.days.everyMonth");
      return `${t(`rules.days.nth.${nth}`, { dow: String(day) })} ${dayName(day)} ${month}`;
    }
    if (!r.from) return "—";
    const date = r.yearly ? dayDate : longDate;
    const range = [r.from, ...(r.to && r.to > r.from ? [r.to] : [])].map(date).join(" – ");
    return r.yearly ? `${range}, ${t("rules.days.yearly")}` : range;
  };
  const days = (g: Pick<DayGroup, "rules">) =>
    [
      ...g.rules.slice(0, RULES).map(dayRule),
      ...(g.rules.length > RULES ? [t("rules.days.more", { n: g.rules.length - RULES })] : []),
    ].join("; ") || t("rules.days.empty");
  const weekText = (week: ScheduleWrite["week"]) => {
    const byTime = new Map<string, number[]>();
    week.forEach((l, i) => {
      if (l.length) byTime.set(list(l), [...(byTime.get(list(l)) ?? []), i + 1]);
    });
    return [...byTime].map(([time, n]) => `${daysText(n)} ${time}`).join("; ") || t("rules.sch.noDay");
  };
  const daysText = (n: number[]) => {
    if (n.length === 7) return t("rules.everyDay");
    return n.join() === "1,2,3,4,5" ? `${dow(1)}–${dow(5)}` : n.map(dow).join(", ");
  };
  const shift = (min: number) =>
    min ? ` ${t("rules.sch.shift", { by: `${min > 0 ? "+" : "−"}${String(Math.abs(min))}` })}` : "";
  const base = (s: ScheduleWrite): string => {
    switch (s.kind) {
      case "week":
        return weekText(s.week);
      case "cycle":
        return t("rules.sch.cycleText", {
          n: s.cycle.length,
          start: longDate(s.cycle.start),
          on: s.cycle.days.filter((l) => l.length).length,
        });
      case "dates": {
        const first = byDate(s.dates)
          .slice(0, RULES)
          .map((x) => (x.date ? shortDate(dateOf(x.date)) : "—"));
        return t("rules.sch.datesText", {
          n: s.dates.length,
          list: first.join(", ") + (s.dates.length > RULES ? "…" : ""),
        });
      }
      case "astro":
        return t(`rules.sch.astroText.${s.astro.window}`, {
          from: shift(s.astro.offsetStartMin),
          to: shift(s.astro.offsetEndMin),
        });
      case "always":
        return t("rules.sch.allDay");
      default:
        return t("rules.sch.never");
    }
  };
  const full = (s: ScheduleWrite) =>
    s.overrides.length
      ? t("rules.sch.withDays", {
          base: base(s),
          days: s.overrides.map((o) => `«${group(o.dayGroupId)}» — ${special(o)}`).join(", "),
        })
      : base(s);
  const weekday = (d: Date) => dayName(dayOf(d));
  const valid = ({ from, to }: ScheduleWrite["valid"]) =>
    [from && t("rules.valid.since", { date: longDate(from) }), to && t("rules.valid.till", { date: longDate(to) })]
      .filter(Boolean)
      .join(" ") || t("rules.valid.ever");
  return {
    ...{ base, full, list, spans, special, group, duration, valid, days, dayRule },
    ...{ shortDate, dayDate, longDate, when, dow, dayName, monthOf, weekday },
  };
}
