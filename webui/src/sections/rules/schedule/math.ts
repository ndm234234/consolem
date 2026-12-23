import type { DayGroup, Schedule, ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { iso } from "../../../core/schedules";

export { iso };

// Время суток — минуты от полуночи; интервал, который переходит за полночь, кончается после 1440
export type Span = readonly [from: number, to: number];
export type Interval = string[];
type Plan = Pick<ScheduleWrite, "kind" | "week" | "overrides" | "valid" | "cycle" | "dates" | "astro">;
export const DAY_MIN = 1440;

const pad = (n: number) => String(n).padStart(2, "0");
export function minutes(hm: string | undefined): number {
  const [h = 0, m = 0] = (hm ?? "").split(":").map(Number);
  return h * 60 + m;
}
export function hm(min: number): string {
  const m = ((Math.round(min) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export function dateOf(text: string): Date {
  const [y = 0, m = 1, d = 1] = text.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** День недели: 1 — понедельник */
export const dow = (d: Date) => d.getDay() || 7;

export function span(i: Interval): Span {
  const from = minutes(i[0]);
  const to = minutes(i[1]);
  return [from, to <= from ? to + DAY_MIN : to];
}
export function union(list: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const [from, to] of list.filter(([a, b]) => b > a).toSorted((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && from <= last[1]) out[out.length - 1] = [last[0], Math.max(last[1], to)];
    else out.push([from, to]);
  }
  return out;
}
/** Из интервалов дня вырезать отрезок. */
export function cut(list: readonly Span[], [from, to]: Span): Span[] {
  return list.flatMap(([a, b]): Span[] =>
    b <= from || a >= to
      ? [[a, b]]
      : [...(a < from ? [[a, from] as const] : []), ...(b > to ? [[to, b] as const] : [])],
  );
}
/** Минуты → поля «начало — конец»; сутки целиком — 00:00–00:00. */
export const toIntervals = (list: readonly Span[]): Interval[] => list.map(([a, b]) => [hm(a), hm(b)]);

// ── Особые дни ──
type GroupRule = DayGroup["rules"][number];
export function groupRuleHits(r: GroupRule, d: Date): boolean {
  if (r.type === "ord") {
    if (r.month && d.getMonth() + 1 !== r.month) return false;
    if (dow(d) !== r.dow) return false;
    if (r.nth === "last") return addDays(d, 7).getMonth() !== d.getMonth();
    return Math.ceil(d.getDate() / 7) === Number(r.nth);
  }
  if (!r.from) return false;
  const to = r.to && r.to >= r.from ? r.to : r.from;
  const x = iso(d);
  if (!r.yearly) return x >= r.from && x <= to;
  const [day, a, b] = [x.slice(5), r.from.slice(5), to.slice(5)];
  return a <= b ? day >= a && day <= b : day >= a || day <= b;
}
export const groupHits = (g: DayGroup | undefined, d: Date) => !!g && g.rules.some((r) => groupRuleHits(r, d));
const LOOK_DAYS = 800;
export function nextDays(g: Pick<DayGroup, "rules">, n: number, from: Date): Date[] {
  const out: Date[] = [];
  for (let i = 0; i < LOOK_DAYS && out.length < n; i++) {
    const d = addDays(from, i);
    if (g.rules.some((r) => groupRuleHits(r, d))) out.push(d);
  }
  return out;
}

// ── День расписания ──
export function cycleDay(c: Plan["cycle"], d: Date): number {
  if (!c.start || !c.length) return -1;
  const days = Math.round((addDays(d, 0).getTime() - dateOf(c.start).getTime()) / 86_400_000);
  return ((days % c.length) + c.length) % c.length;
}
function base(s: Plan, d: Date): Span[] {
  switch (s.kind) {
    case "always":
      return [[0, DAY_MIN]];
    case "week":
      return (s.week[dow(d) - 1] ?? []).map(span);
    case "cycle":
      return (s.cycle.days[cycleDay(s.cycle, d)] ?? []).map(span);
    case "dates":
      return (s.dates.find((x) => x.date === iso(d))?.intervals ?? []).map(span);
    case "astro":
      return astro(s.astro, d);
    default:
      return [];
  }
}
type DaySource = { type: "base" } | { type: "out" } | { type: "special"; n: number };
/** День без хвоста вчерашнего интервала. Из подходящих особых дней действует первый. */
export function ownDay(s: Plan, groups: readonly DayGroup[], d: Date): { spans: Span[]; source: DaySource } {
  const x = iso(d);
  if ((s.valid.from && x < s.valid.from) || (s.valid.to && x > s.valid.to))
    return { spans: [], source: { type: "out" } };
  const n = s.overrides.findIndex((o) =>
    groupHits(
      groups.find((g) => g.id === o.dayGroupId),
      d,
    ),
  );
  const o = s.overrides[n];
  if (!o) return { spans: base(s, d), source: { type: "base" } };
  const source: DaySource = { type: "special", n };
  switch (o.mode) {
    case "none":
      return { spans: [], source };
    case "full":
      return { spans: [[0, DAY_MIN]], source };
    case "same":
      return { spans: (s.week[(o.dow ?? 1) - 1] ?? []).map(span), source };
    case "custom":
      return { spans: (o.intervals ?? []).map(span), source };
  }
}
/** День целиком: свои интервалы и то, что перешло через полночь. */
export function daySpans(s: Plan, groups: readonly DayGroup[], d: Date): Span[] {
  const own = ownDay(s, groups, d).spans.map(([a, b]): Span => [a, Math.min(b, DAY_MIN)]);
  const carry = ownDay(s, groups, addDays(d, -1)).spans.filter(([, b]) => b > DAY_MIN);
  return union([...own, ...carry.map(([, b]): Span => [0, Math.min(b - DAY_MIN, DAY_MIN)])]);
}
export function isActive(s: Plan, groups: readonly DayGroup[], at: Date): boolean {
  const m = at.getHours() * 60 + at.getMinutes();
  return daySpans(s, groups, at).some(([a, b]) => m >= a && m < b);
}

// ── Солнце ──
// Восход и закат по «Almanac for Computers», минуты местного времени объекта
export type Sun = number | "day" | "night";
export function sun(d: Date, a: Plan["astro"], rise: boolean): Sun {
  const R = Math.PI / 180;
  const n = Math.round((addDays(d, 0).getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86_400_000);
  const lh = a.lon / 15;
  const t = n + ((rise ? 6 : 18) - lh) / 24;
  const M = 0.9856 * t - 3.289;
  const L = (M + 1.916 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 282.634 + 720) % 360;
  const ra = (Math.atan(0.91764 * Math.tan(L * R)) / R + 720) % 360;
  const RA = (ra + Math.floor(L / 90) * 90 - Math.floor(ra / 90) * 90) / 15;
  const sinD = 0.39782 * Math.sin(L * R);
  const cosH = (Math.cos(90.833 * R) - sinD * Math.sin(a.lat * R)) / (Math.cos(Math.asin(sinD)) * Math.cos(a.lat * R));
  if (cosH > 1) return "night";
  if (cosH < -1) return "day";
  const acos = Math.acos(cosH) / R;
  const T = (rise ? 360 - acos : acos) / 15 + RA - 0.06571 * t - 6.622;
  return Math.round(((((T - lh + a.utcOffsetHours) % 24) + 48) % 24) * 60);
}
function astro(a: Plan["astro"], d: Date): Span[] {
  const rise = sun(d, a, true);
  const set = sun(d, a, false);
  if (a.window === "day") {
    if (typeof rise === "string" || typeof set === "string")
      return rise === "day" || set === "day" ? [[0, DAY_MIN]] : [];
    return [[rise + a.offsetStartMin, set + a.offsetEndMin]];
  }
  if (typeof set === "string") return set === "night" ? [[0, DAY_MIN]] : [];
  const next = sun(addDays(d, 1), a, true);
  return [[set + a.offsetStartMin, DAY_MIN + (typeof next === "string" ? 0 : next) + a.offsetEndMin]];
}

// ── Правка ──
const days = (n: number): Interval[][] => Array.from({ length: n }, () => []);
export function writeOf(s: Schedule): ScheduleWrite {
  const { name, kind, week, overrides, valid, cycle, dates, astro: sunny, owner } = s;
  return { name, kind, week, overrides, valid, cycle, dates, astro: sunny, owner };
}
/** Даты по порядку. В форме порядок не меняют: строка уехала бы из-под курсора. */
export const byDate = (dates: ScheduleWrite["dates"]) =>
  dates.toSorted((a, b) => (a.date < b.date ? -1 : Number(a.date > b.date)));
export const resizeCycle = (c: Plan["cycle"], length: number): Plan["cycle"] => ({
  ...c,
  length,
  days: [...c.days, ...days(Math.max(0, length - c.days.length))].slice(0, length),
});

type ScheduleError = "name" | "nameLong" | "interval" | "cycleStart" | "date" | "special" | "valid";
export const NAME_MAX = 100;
/** Почему расписание сохранить нельзя. */
export function scheduleError(s: ScheduleWrite): ScheduleError | null {
  const bad = (l: readonly Interval[]) => l.some((i) => !i[0] || !i[1]);
  if (!s.name.trim()) return "name";
  if (Array.from(s.name.trim()).length > NAME_MAX) return "nameLong";
  if (s.kind === "week" && s.week.some(bad)) return "interval";
  if (s.kind === "cycle") {
    if (!s.cycle.start) return "cycleStart";
    if (s.cycle.days.some(bad)) return "interval";
  }
  if (s.kind === "dates") {
    if (s.dates.some((x) => !x.date)) return "date";
    if (s.dates.some((x) => bad(x.intervals))) return "interval";
  }
  if (s.overrides.some((o) => o.mode === "custom" && bad(o.intervals ?? []))) return "special";
  return s.valid.from && s.valid.to && s.valid.to < s.valid.from ? "valid" : null;
}

export const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
/** Что перешло через полночь из этого дня в следующий. */
export const carryOf = (list: readonly Interval[] | undefined): Span[] =>
  (list ?? []).map(span).flatMap(([, b]): Span[] => (b > DAY_MIN ? [[0, b - DAY_MIN]] : []));
