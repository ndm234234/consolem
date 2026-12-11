import { distance, isPoint } from "../frame/geometry";
import { isRecord } from "../../core/draft/draft";
import type { Point } from "../frame/geometry";
import { rectPoints } from "../frame/areas";
import type { Values } from "./family";
import type { ZoneMode } from "./zoneMode";

type Points = readonly Point[];
/** Зона или исключение детектора на кадре. */
export interface Area {
  type: "in" | "ex";
  points: Points;
  /** Как область записана на сервере: имя и другие её поля */
  raw: Readonly<Record<string, unknown>>;
  /** Прямоугольник по осям: у видов с режимом зон rect */
  rect?: true;
}
type Mode = Pick<ZoneMode, "rect" | "line"> | null;

export const pointsOf = (v: unknown): Point[] => (Array.isArray(v) ? v.filter(isPoint) : []);

export const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** Прямоугольник и многоугольник — точками; линия — не область. */
export function polygonOf(zone: unknown): Point[] | null {
  if (!isRecord(zone) || zone["shape"] === "line" || zone["shape"] === "polyline") return null;
  const points = pointsOf(zone["points"]);
  const [a, b] = points;
  if (zone["shape"] === "rect" && a && b && points.length === 2)
    return box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
  return points.length > 2 ? points : null;
}
export function lineOf(zone: unknown): Point[] | null {
  const points = polylineOf(zone);
  return points?.length === 2 ? points : null;
}
/** Линия детектора: две точки или ломаная. */
export function polylineOf(zone: unknown): Point[] | null {
  if (!isRecord(zone) || (zone["shape"] !== "line" && zone["shape"] !== "polyline")) return null;
  const points = pointsOf(zone["points"]);
  return points.length > 1 ? points : null;
}
/** Новые точки линии; название и описание прежние. */
export const lineZone = (zone: unknown, points: Points) => ({
  ...(isRecord(zone) && polylineOf(zone) ? named(zone) : {}),
  shape: points.length > 2 ? "polyline" : "line",
  points,
});

/** Название, описание, передняя сторона и пересечение границы. */
export interface ZoneMeta {
  name: string;
  description: string;
  /** Первая точка передней стороны */
  frontEdge: number | null;
  crossing: string;
}
export function metaOf(raw: unknown): ZoneMeta {
  const at = isRecord(raw) ? raw : {};
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    name: text(at["name"]),
    description: text(at["description"]),
    frontEdge: typeof at["frontEdge"] === "number" ? at["frontEdge"] : null,
    crossing: text(at["crossing"]),
  };
}
/** Одно поле зоны: пустое значение снимает его. */
export function withMeta(raw: Record<string, unknown>, name: keyof ZoneMeta, value: unknown): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== name));
  return value === "" || value === null ? rest : { ...rest, [name]: value };
}

/** Та же передняя сторона после новой или удалённой точки; null — её точку удалили. */
export function frontAfter(was: Points, next: Points, front: number): number | null {
  if (was.length === next.length) return front;
  const [longer, shorter] = next.length > was.length ? [next, was] : [was, next];
  const at = longer.findIndex((p, i) => !shorter[i] || distance(p, shorter[i]) > 0);
  if (longer === next) return at <= front ? front + 1 : front;
  if (at === front || at === (front + 1) % was.length) return null;
  return at < front ? front - 1 : front;
}

/** Области детектора: первая зона хранится в zone, остальные и исключения — в extraZones.
 * mode — режим зон других видов: прямоугольники и линия в zone (тогда области — только в extraZones). */
export function areasOf({ zone, extraZones }: Values, mode: Mode = null): Area[] {
  const extra = (Array.isArray(extraZones) ? extraZones : []).filter(isRecord).map((raw): Area => {
    const points = pointsOf(raw["points"]);
    const type = raw["type"] === "ex" ? "ex" : "in";
    return mode?.rect && raw["shape"] === "rect" && points.length > 1
      ? { type, points: rectPoints(points), raw, rect: true }
      : { type, points, raw };
  });
  // Запрещённое направление: область из мастера лежит в zone — окно показывает её областью, пока своей нет
  const own = !mode?.line || !extra.some((a) => a.type === "in");
  const main = own ? mainArea(zone, mode) : null;
  const all = [...(main ? [main] : []), ...extra];
  // Порядок — как после записи: первая зона впереди
  const first = all.find((a) => a.type === "in");
  return first ? [first, ...all.filter((a) => a !== first)] : all;
}
function mainArea(zone: unknown, mode: Mode): Area | null {
  const points = polygonOf(zone);
  if (!points || !isRecord(zone)) return null;
  if (!mode?.rect) return { type: "in", points, raw: zone };
  // Драка: многоугольник из мастера окно берёт охватывающим прямоугольником
  const rect = zone["shape"] === "rect" || mode.rect === "only";
  return rect ? { type: "in", points: rectPoints(points), raw: zone, rect: true } : { type: "in", points, raw: zone };
}

/** Области → поля детектора. Линия в zone (у детектора линии) остаётся. */
export function zonesOf(
  areas: readonly Area[],
  { zone }: Values,
  mode: Mode = null,
): { zone: unknown; extraZones: unknown } {
  const line = polylineOf(zone) !== null;
  const keeps = mode?.line ? line : isRecord(zone) && !polygonOf(zone);
  const first = keeps || mode?.line ? undefined : areas.find((a) => a.type === "in");
  const rest = areas.filter((a) => a !== first);
  // У нейроклассификатора каждая область называет фигуру; прямоугольник — четыре угла по осям
  const shaped = (a: Area) =>
    mode?.rect === "pick"
      ? { shape: a.rect ? "rect" : "polygon", points: a.rect ? rectPoints(a.points) : a.points }
      : { points: a.points };
  return {
    zone: first ? mainZone(first) : keeps ? zone : undefined,
    extraZones: rest.length ? rest.map((a) => ({ ...named(a.raw), type: a.type, ...shaped(a) })) : undefined,
  };
}
function mainZone({ points, raw, rect }: Area) {
  // Прямоугольник, который не трогали, остаётся прямоугольником
  const { frontEdge, crossing } = metaOf(raw);
  // Передняя сторона и пересечение бывают только у многоугольника
  const plain = frontEdge === null && !crossing;
  if (raw["shape"] !== undefined && plain && JSON.stringify(polygonOf(raw)) === JSON.stringify(points)) return raw;
  if (rect) {
    const [a, , b] = rectPoints(points);
    return { ...named(raw), shape: "rect", points: [a, b] };
  }
  return { ...named(raw), shape: "polygon", points };
}
const named = (raw: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(raw).filter(([name]) => name !== "shape" && name !== "type"));

/** Область 2 счётчика посетителей и перехода из области в область. */
export const zoneToOf = ({ zoneTo }: Values): Point[] | null =>
  isRecord(zoneTo) && pointsOf(zoneTo["points"]).length > 2 ? pointsOf(zoneTo["points"]) : null;

/** Новый поддетектор: где он стоит на кадре и с чего начинает. */
export function newSubdetector(kind: string): Record<string, unknown> {
  const area = {
    mask: box(0.02, 0.3, 0.18, 0.62),
    stop: box(0.72, 0.66, 0.97, 0.88),
    abandoned: box(0.72, 0.66, 0.97, 0.88),
    multi: box(0.05, 0.6, 0.95, 0.98),
  }[kind];
  const line: Point[] = [
    [0.6, 0.6],
    [0.6, 0.95],
  ];
  const timeSec = { dwell: 30, stop: 10, abandoned: 10, a2a: 0 }[kind];
  return {
    subdetectorKind: kind,
    enabled: true,
    zone: isLine(kind)
      ? {
          shape: "line",
          points:
            kind === "stripe"
              ? [
                  [0.5, 0.3],
                  [0.5, 0.9],
                ]
              : line,
        }
      : { shape: "polygon", points: area ?? box(0.55, 0.6, 0.75, 0.8) },
    ...(kind === "line" && { direction: "both" }),
    ...(kind === "a2a" && { zoneTo: { points: box(0.78, 0.6, 0.96, 0.8) } }),
    ...((kind === "dwell" || kind === "a2a") && { timeMode: "gt" }),
    ...(timeSec !== undefined && { timeSec }),
    ...(kind === "multi" && { minObjects: 3 }),
    ...(kind === "abandoned" && { lostObjectType: "any" }),
    ...(kind !== "mask" && { classes: ["person", "car", "bike"] }),
  };
}
export const isLine = (kind: unknown) => kind === "line" || kind === "stripe";
