import { clamp, HEIGHT, isPoint, shift, WIDTH, type Point } from "../frame/geometry";
import { isRecord } from "../../core/draft/draft";
import type { Settings, Values } from "./family";
import { box, pointsOf } from "./zones";

/** Рейка: основание и верх на одной вертикали. */
export interface Rod {
  points: readonly [Point, Point];
  heightM: number;
}
/** Счётчик людей: прямоугольник и лучи сектора «Вход», градусы от направления вверх по часовой стрелке. */
export interface PeopleZone {
  rect: readonly [Point, Point];
  entryDeg: readonly [number, number];
}
type Segment = readonly [Point, Point];
export const GAUGE_NUMBERS = ["max", "min", "step", "visibleMin", "visibleMax"] as const;
type GaugeNumber = (typeof GAUGE_NUMBERS)[number];
/** Уровень воды: четыре угла шкалы, линии события и предупреждения. */
export interface Gauge extends Record<GaugeNumber, number> {
  scale: readonly Point[];
  eventLine: Segment;
  warningLine: Segment;
}
export type Human = readonly [width: number, height: number];

export const hasRods = ({ family, builtin, has }: Settings) =>
  (family === "tracker" || family === "neural") && !builtin && has("levelingRods");
export const hasHuman = ({ family, builtin, has }: Settings) => family === "crowd" && !builtin && has("humanSize");

const pairOf = (v: unknown): Segment | null => {
  const [a, b] = pointsOf(v);
  return a && b ? [a, b] : null;
};
const num = (v: unknown, byDefault: number) => (typeof v === "number" ? v : byDefault);

export function rodsOf({ levelingRods }: Values): Rod[] {
  if (!Array.isArray(levelingRods)) return [];
  return levelingRods.filter(isRecord).flatMap((r) => {
    const points = pairOf(r["points"]);
    return points ? [{ points, heightM: num(r["heightM"], 1.7) }] : [];
  });
}
export function peopleOf({ peopleZone }: Values): PeopleZone | null {
  const rect = isRecord(peopleZone) ? pairOf(peopleZone["rect"]) : null;
  if (!rect || !isRecord(peopleZone)) return null;
  const rays = peopleZone["entryDeg"];
  const [a, b] = Array.isArray(rays) ? (rays as unknown[]) : [];
  return { rect, entryDeg: [num(a, 270), num(b, 90)] };
}
export function gaugeOf({ waterGauge: g }: Values): Gauge | null {
  if (!isRecord(g)) return null;
  const scale = pointsOf(g["scale"]);
  const [eventLine, warningLine] = [pairOf(g["eventLine"]), pairOf(g["warningLine"])];
  if (scale.length !== 4 || !eventLine || !warningLine) return null;
  const { max, min, step, visibleMin, visibleMax } = NEW_GAUGE;
  return {
    scale,
    eventLine,
    warningLine,
    max: num(g["max"], max),
    min: num(g["min"], min),
    step: num(g["step"], step),
    visibleMin: num(g["visibleMin"], visibleMin),
    visibleMax: num(g["visibleMax"], visibleMax),
  };
}
export const humanOf = ({ humanSize }: Values): Human | null => (isPoint(humanSize) ? humanSize : null);

export const NEW_HUMAN: Human = [0.05, 0.28];
// prettier-ignore
export const NEW_PEOPLE: PeopleZone = { rect: [[0.3, 0.6], [0.62, 0.97]], entryDeg: [270, 90] };
export const NEW_GAUGE: Gauge = {
  scale: box(0.8, 0.26, 0.84, 0.62),
  eventLine: [[0.72, 0.34], [0.92, 0.34]], // prettier-ignore
  warningLine: [[0.72, 0.47], [0.92, 0.47]], // prettier-ignore
  max: 20,
  min: 0,
  step: 1,
  visibleMin: 0,
  visibleMax: 1,
};
export const RODS_MAX = 32;
// Основания не на одной прямой: такие рейки сервер не примет
// prettier-ignore
const ROD_AT: readonly Point[] = [[0.22, 0.95], [0.5, 0.8], [0.76, 0.92], [0.36, 0.86], [0.64, 0.98], [0.12, 0.84]];
export function newRod(n: number): Rod {
  const [x0, y] = ROD_AT[n % ROD_AT.length] ?? [0.5, 0.8];
  const round = (v: number) => Number(v.toFixed(3));
  const x = round(x0 + Math.floor(n / ROD_AT.length) * 0.03);
  // Дальняя рейка короче
  return { points: [[x, y], [x, round(y - round(0.12 + (y - 0.75) * 0.9))]], heightM: 1.7 }; // prettier-ignore
}
/** Основания всех реек на одной прямой. */
export function onOneLine(rods: readonly Rod[]): boolean {
  const [a, b, ...rest] = rods.map((r) => r.points[0]);
  if (!a || !b || !rest.length) return false;
  return rest.every((q) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) < 1e-9);
}

function scaleEnds({ scale: [a, b, c, d] }: Gauge): { top: number; bottom: number } {
  const y = (p: Point | undefined, q: Point | undefined) => ((p?.[1] ?? 0) + (q?.[1] ?? 0)) / 2;
  return { top: y(a, b), bottom: y(c, d) };
}
/** Отметка линии в единицах шкалы; у шкалы нет высоты — null. */
export function levelOf(gauge: Gauge, [a, b]: Segment): number | null {
  const { top, bottom } = scaleEnds(gauge);
  if (Math.abs(bottom - top) < 1e-6) return null;
  const share = (bottom - (a[1] + b[1]) / 2) / (bottom - top);
  return Math.round((gauge.min + share * (gauge.max - gauge.min)) * 100) / 100;
}
/** Линия на отметке шкалы: горизонтально. */
export function lineAt(gauge: Gauge, [a, b]: Segment, level: number): Segment {
  const { top, bottom } = scaleEnds(gauge);
  if (gauge.max === gauge.min) return [a, b];
  const y = clamp(bottom - ((level - gauge.min) / (gauge.max - gauge.min)) * (bottom - top));
  return [[a[0], y], [b[0], y]]; // prettier-ignore
}

/** Что тянут: «rod:0:1» — конец рейки, «rod:0» — вся рейка, «people:a0» — луч, «water:scale:2» — угол. */
export interface Grab {
  key: string;
  from: Point;
  values: Values;
  humanAt: Point;
}
/** Куда фигура пришла: поле и его значение; humanAt — место рамки человека, его хранит только окно. */
/** Поле фигуры по началу её ключа. */
const FIELDS = { rod: "levelingRods", human: "humanSize", people: "peopleZone", water: "waterGauge" };
type MarkKind = keyof typeof FIELDS;
const isMark = (kind: string): kind is MarkKind => kind in FIELDS;
/** Фигуру с этим ключом можно двигать. */
export const canMove = ({ open }: Pick<Settings, "open">, key: string) => {
  const [kind = ""] = key.split(":");
  return isMark(kind) && open(FIELDS[kind]);
};
/** Хоть одну фигуру детектора можно двигать. */
export const canMark = ({ has, open }: Pick<Settings, "has" | "open">) =>
  Object.values(FIELDS).some((name) => has(name) && open(name));

type Moved = { field: string; value: unknown } | { humanAt: Point } | null;

const moveEnd = (s: Segment, i: string | undefined, p: Point): Segment =>
  i === "0" || i === "c0" ? [p, s[1]] : [s[0], p];
function shiftPair([a, b]: Segment, dx: number, dy: number): Segment {
  const [p = a, q = b] = shift([a, b], dx, dy);
  return [p, q];
}

export function moveMark({ key, from, values, humanAt }: Grab, at: Point): Moved {
  const [what, part, index] = key.split(":");
  const [dx, dy] = [at[0] - from[0], at[1] - from[1]];
  if (what === "rod") {
    const rods = rodsOf(values);
    const rod = rods[Number(part)];
    if (!rod) return null;
    const points = index === undefined ? shiftPair(rod.points, dx, dy) : moveRod(rod.points, index, at);
    return { field: "levelingRods", value: rods.with(Number(part), { ...rod, points }) };
  }
  if (what === "human") {
    if (!part) return { humanAt: shift([humanAt], dx, dy)[0] ?? humanAt };
    const size = [Math.abs(at[0] - humanAt[0]) * 2, humanAt[1] - at[1]];
    return { field: "humanSize", value: size.map((v) => clamp(v, 0.01)) };
  }
  if (what === "people") {
    const zone = peopleOf(values);
    if (!zone) return null;
    const { rect, entryDeg } = zone;
    if (part === "a0" || part === "a1") {
      const angle = angleOf(rect, at);
      return {
        field: "peopleZone",
        value: { ...zone, entryDeg: part === "a0" ? [angle, entryDeg[1]] : [entryDeg[0], angle] },
      };
    }
    const next = part ? moveEnd(rect, part, at) : shiftPair(rect, dx, dy);
    return { field: "peopleZone", value: { ...zone, rect: next } };
  }
  const gauge = gaugeOf(values);
  if (what !== "water" || !gauge) return null;
  const put = (next: Partial<Gauge>) => ({ field: "waterGauge", value: { ...gauge, ...next } });
  if (part === "scale")
    return put({ scale: index === undefined ? shift(gauge.scale, dx, dy) : gauge.scale.with(Number(index), at) });
  if (part !== "eventLine" && part !== "warningLine") return null;
  const line = gauge[part];
  return put({ [part]: index === undefined ? shiftPair(line, dx, dy) : moveEnd(line, index, at) });
}
/** Основание ведёт рейку за собой, верх ходит только по высоте. */
function moveRod([base, top]: Segment, end: string, [x, y]: Point): Segment {
  if (end === "1") return [base, [base[0], Math.max(0, Math.min(y, base[1] - 0.03))]];
  const bottom = Math.max(0.04, y);
  return [[x, bottom], [x, Math.min(top[1], bottom - 0.03)]]; // prettier-ignore
}
function angleOf([[x0, y0], [x1, y1]]: Segment, [x, y]: Point): number {
  const [dx, dy] = [(x - (x0 + x1) / 2) * WIDTH, (y - (y0 + y1) / 2) * HEIGHT];
  return (Math.round((Math.atan2(dx, -dy) * 180) / Math.PI) + 360) % 360;
}
