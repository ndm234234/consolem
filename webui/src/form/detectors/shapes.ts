import { isRecord } from "../../core/draft/draft";
import { toast } from "../../ui/toasts";
import type { useT } from "../../core/i18n/I18n";
import type { Point } from "../frame/geometry";
import type { Settings, Values } from "./family";
import type { Draw, Shape } from "./useFrame";
import { zoneModeOf, type ZoneMode } from "./zoneMode";
import {
  areasOf,
  frontAfter,
  isLine,
  lineOf,
  lineZone,
  metaOf,
  pointsOf,
  polygonOf,
  polylineOf,
  withMeta,
  zonesOf,
  zoneToOf,
  type Area,
} from "./zones";

type T = ReturnType<typeof useT>;
type Points = readonly Point[];
interface Drawn {
  shapes: Shape[];
  draws: Draw[];
}
const SUB_COLORS = ["#c084fc", "#f59e0b", "#22d3ee", "#f472b6"];
export const subColor = (i: number) => SUB_COLORS[i % SUB_COLORS.length] ?? "";
const color = (look: "in" | "ex" | "s2" | "cal" | "ln") => `var(--dw-${look})`;

/** Фигура, которая на кадре одна: есть — её правят, нарисовали снова — заменили. */
function single(shape: Omit<Shape, "points">, points: Points | null, tool: Draw["tool"], what = shape.name): Drawn {
  const { key, set } = shape;
  const add = (next: Points) => {
    set(next);
    return key;
  };
  return {
    shapes: points ? [{ ...shape, points }] : [],
    draws: [{ key, tool, name: what, color: shape.color, add }],
  };
}
const join = (...all: Drawn[]): Drawn => ({
  shapes: all.flatMap((d) => d.shapes),
  draws: all.flatMap((d) => d.draws),
});

/** Зоны, линия и калибровка детектора. */
export function detectorShapes(s: Settings, t: T): Drawn {
  const { values, family, has, set } = s;
  // У счётчика людей и уровня воды вместо зоны своя фигура
  if (family === "people" || family === "water") return { shapes: [], draws: [] };
  if (family === "visitors") return visitorShapes(s, t);
  const mode = zoneModeOf(s);
  if (family === "other" && !mode) return { shapes: [], draws: [] };
  const all = [zoneShapes(s, t)];
  if (family === "linecross" || mode?.line) {
    const { zone } = values;
    const meta = metaOf(zone);
    all.push(
      single(
        {
          key: "line",
          owner: "det",
          look: "line",
          color: color("ln"),
          name: meta.name,
          row: meta.name || t("det.zone.line"),
          open: true,
          meta: {
            ...meta,
            unnamed: t("det.zone.line"),
            set: (name, value) => set("zone", withMeta(zone as Area["raw"], name, value)),
          },
          direction: values["direction"],
          set: (points) => {
            set("zone", lineZone(zone, points));
            // Запрещённое направление: область из мастера (в zone) уходит в extraZones, линия встаёт в zone
            if (mode?.line && polygonOf(zone))
              set("extraZones", zonesOf(areasOf(values, mode), { zone: undefined }, mode).extraZones);
          },
        },
        polylineOf(zone),
        "polyline",
        t("det.draw.line"),
      ),
    );
  }
  const area = pointsOf(values["speedCalibArea"]);
  if (family === "lpr" && has("speedCalibArea"))
    all.push(
      single(
        {
          key: "cal",
          owner: "det",
          look: "cal",
          color: color("cal"),
          name: t("det.draw.cal"),
          set: (points) => set("speedCalibArea", points),
          remove: () => set("speedCalibArea", undefined),
        },
        area.length ? area : null,
        "quad",
      ),
    );
  return join(...all);
}

/** Зона вида без своих фигур в мастере: одна, прямоугольник или полигон (wizardModeOf). */
export const wizardZoneShapes = (s: Settings, t: T, mode: ZoneMode): Drawn => zoneShapes(s, t, mode);

function zoneShapes(s: Settings, t: T, mode: ZoneMode | null = zoneModeOf(s)): Drawn {
  const { values, family, has, set } = s;
  const areas = areasOf(values, mode);
  const line = family === "linecross";
  const save = (next: readonly Area[]) => {
    const { zone, extraZones } = zonesOf(next, values, mode);
    // У детектора линии zone — линия, области её не касаются
    if (!line && !mode?.line) set("zone", zone);
    else if (mode?.line && zone === undefined && values["zone"] !== undefined) set("zone", undefined);
    if (has("extraZones")) set("extraZones", extraZones);
  };
  const shapes = areas.map(({ type, points, raw, rect }, i): Shape => {
    const n = areas.slice(0, i + 1).filter((a) => a.type === type).length;
    const meta = metaOf(raw);
    const unnamed = t(type === "in" && mode?.area ? "det.zone.area" : `det.zone.${type}`, { n });
    const change = (next: Partial<Area>) => save(areas.map((a, j) => (j === i ? { ...a, ...next } : a)));
    return {
      key: `area:${i}`,
      owner: "det",
      look: type,
      color: color(type),
      name: meta.name || unnamed,
      points,
      ...(rect && { rect }),
      meta: {
        ...meta,
        unnamed,
        set: (name, value) => change({ raw: withMeta(raw, name, value) }),
      },
      set: (next) => {
        const was = meta.frontEdge;
        const front = was === null ? null : frontAfter(points, next, was);
        if (front !== was) {
          if (front === null) toast(t("det.zone.frontLost"));
          change({ points: next, raw: withMeta(raw, "frontEdge", front) });
        } else change({ points: next });
      },
      remove: () => save(areas.filter((_, j) => j !== i)),
    };
  });
  // Одна область: новая заменяет прежнюю. Ключ рисования: in, ex; у прямоугольника — in:rect, у многоугольника — in:poly
  const one = !has("extraZones") || mode?.one === true;
  const draw = (type: Area["type"], shape?: "rect" | "poly"): Draw => ({
    key: shape ? `${type}:${shape}` : type,
    tool: shape === "rect" ? "rect" : shape === "poly" ? "poly" : "area",
    name: t(type === "in" && mode?.area && (mode.one || mode.rect) ? "det.draw.area" : `det.draw.${type}`),
    color: color(type),
    add: (points) => {
      const rect = shape === "rect" ? ({ rect: true } as const) : {};
      const kept = type === "in" && one ? areas.filter((a) => a.type !== "in") : areas;
      const next = [...kept, { type, points, raw: {}, ...rect }];
      save(next);
      const first = type === "in" && !kept.some((a) => a.type === "in");
      return `area:${first ? 0 : next.length - 1}`;
    },
  });
  if (mode?.rect === "only") return { shapes, draws: [draw("in", "rect")] };
  if (mode?.rect === "pick") return { shapes, draws: [draw("in", "rect"), draw("in", "poly")] };
  // Запрещённое направление: в мастере область — прямоугольник или многоугольник на выбор
  if (mode?.line) return { shapes, draws: [draw("in"), draw("in", "rect"), draw("in", "poly")] };
  return { shapes, draws: [...(line ? [] : [draw("in")]), ...(has("extraZones") && !mode?.line ? [draw("ex")] : [])] };
}

/** Счётчик посетителей: zone — область 1, zoneTo — область 2. */
function visitorShapes({ values, has, set }: Settings, t: T): Drawn {
  const one = single(
    {
      key: "visit:1",
      owner: "det",
      look: "in",
      color: color("in"),
      name: t("det.visit.area", { n: 1 }),
      set: (points) => set("zone", { shape: "polygon", points }),
    },
    polygonOf(values["zone"]),
    "area",
  );
  if (!has("zoneTo")) return one;
  const two = single(
    {
      key: "visit:2",
      owner: "det",
      look: "s2",
      color: color("s2"),
      name: t("det.visit.area", { n: 2 }),
      set: (points) => set("zoneTo", { points }),
    },
    zoneToOf(values),
    "area",
  );
  return join(one, two);
}
/** Поменять области счётчика местами. */
export function swapAreas({ values, set }: Settings) {
  const [one, two] = [polygonOf(values["zone"]), zoneToOf(values)];
  if (!one || !two) return;
  set("zone", { shape: "polygon", points: two });
  set("zoneTo", { points: one });
}

/** Поддетектор: объект или ещё не созданный. */
export interface Sub {
  id: string;
  name: string;
  values: Values;
  set: (name: string, value: unknown) => void;
  rename: (name: string) => void;
  remove: () => void;
  /** Ещё не создан */
  fresh: boolean;
  /** Это поле можно менять; поля, которого у вида нет, ничего не закрывает */
  open: (name: string) => boolean;
  /** Имя можно менять */
  canName: boolean;
}
/** Фигуры поддетектора на кадре правят (canDraw у детектора). */
export const canDrawSub = ({ open }: Pick<Sub, "open">) => ["zone", "extraZones", "zoneTo"].every(open);
/** Что вид поддетектора разрешает: свои области и исключения (extraZones) и их предел. */
export interface SubRules {
  extra: boolean;
  /** Областей и исключений вместе не больше; null — без предела */
  max: number | null;
}
/** Свои исключения — у всех видов, кроме маски; «Область 2…N» — только у «Множества объектов». */
export const hasExclusions = (kind: unknown, rules: SubRules) => rules.extra && kind !== "mask";
/** Новая фигура в extraZones не влезет. */
export const extraFull = ({ values }: Pick<Sub, "values">, rules: SubRules) =>
  rules.max !== null && (Array.isArray(values["extraZones"]) ? values["extraZones"].length : 0) >= rules.max;

/** Линия, области и исключения поддетектора. */
export function subShapes(sub: Sub, index: number, t: T, rules: SubRules): Drawn {
  const { id, name, values, set } = sub;
  const kind = values["subdetectorKind"];
  const common = { owner: id, color: subColor(index) };
  const own = hasExclusions(kind, rules) ? [extraShapes(sub, index, t, rules)] : [];
  if (isLine(kind)) {
    const width = typeof values["width"] === "number" ? values["width"] : 5;
    const shape = {
      ...common,
      key: `${id}/1`,
      look: "line" as const,
      name,
      direction: values["direction"],
      ...(kind === "stripe" && { band: width }),
    };
    const line = single(
      { ...shape, set: (points) => set("zone", { shape: "line", points }) },
      lineOf(values["zone"]),
      "line",
    );
    return join(line, ...own);
  }
  const second = kind === "a2a" ? zoneToOf(values) : null;
  const multi = kind === "multi" && own.length > 0;
  const more = multi ? areasOf({ extraZones: values["extraZones"] }).filter((a) => a.type === "in") : [];
  const all = [
    single(
      {
        ...common,
        key: `${id}/1`,
        look: kind === "mask" ? "mask" : "sub",
        name: second ? `1 · ${name}` : name,
        row: t("det.zone.area", { n: 1 }),
        // Стрелки к области 2: без поля — «Из 1 в 2», как в старой
        ...(kind === "a2a" && { toward: `${id}/2`, direction: values["direction"] ?? "ab" }),
        set: (points) => set("zone", { ...zoneMeta(values["zone"]), shape: "polygon", points }),
        // Первую область «Множества объектов» можно убрать, если есть другие: её место занимает следующая
        ...(more.length > 0 && { remove: () => dropFirst(sub) }),
      },
      polygonOf(values["zone"]),
      "area",
    ),
  ];
  if (kind === "a2a")
    all.push(
      single(
        {
          ...common,
          key: `${id}/2`,
          look: "sub",
          name: "2",
          row: t("det.zone.area", { n: 2 }),
          set: (points) => set("zoneTo", { points }),
        },
        second,
        "area",
      ),
    );
  return join(...all, ...own);
}

const zoneMeta = (zone: unknown) =>
  isRecord(zone) ? Object.fromEntries(Object.entries(zone).filter(([k]) => k !== "shape" && k !== "points")) : {};
/** Убрать первую область: в zone встают точки и поля следующей. */
function dropFirst({ values, set }: Sub) {
  const extra = Array.isArray(values["extraZones"]) ? values["extraZones"].filter(isRecord) : [];
  const next = extra.find((x) => x["type"] !== "ex");
  if (!next) return;
  const rest = Object.fromEntries(Object.entries(next).filter(([k]) => k !== "type"));
  set("zone", { ...rest, shape: "polygon", points: pointsOf(next["points"]) });
  const left = extra.filter((x) => x !== next);
  set("extraZones", left.length ? left : undefined);
}

/** Свои области (у «Множества объектов») и исключения поддетектора — вдобавок к исключениям детектора. */
function extraShapes({ id, name, values, set }: Sub, index: number, t: T, rules: SubRules): Drawn {
  const kind = values["subdetectorKind"];
  const extra = areasOf({ extraZones: values["extraZones"] });
  const save = (next: readonly Area[]) =>
    set("extraZones", next.length ? next.map(({ type, points, raw }) => ({ ...raw, type, points })) : undefined);
  // «Область 2…N» видны только у «Множества объектов»; у других видов они остаются в extraZones как были
  const areas = kind === "multi";
  const shapes = extra.flatMap(({ type, points }, i): Shape[] => {
    if (type === "in" && !areas) return [];
    const n = extra.slice(0, i + 1).filter((a) => a.type === type).length;
    const label = type === "in" ? t("det.zone.area", { n: n + 1 }) : t("det.zone.ex", { n });
    return [
      {
        owner: id,
        key: `${id}/${type === "in" ? "i" : "x"}${i}`,
        look: type === "in" ? "sub" : "ex",
        color: type === "in" ? subColor(index) : color("ex"),
        row: label,
        name: `${label} · ${name}`,
        points,
        set: (next) => save(extra.map((a, j) => (j === i ? { ...a, points: next } : a))),
        remove: () => save(extra.filter((_, j) => j !== i)),
      },
    ];
  });
  const add = (type: Area["type"]) => (points: Points) => {
    if (rules.max !== null && extra.length >= rules.max) {
      toast(t("det.sub.extraMax", { n: rules.max }));
      return `${id}/x`;
    }
    save([...extra, { type, points, raw: {} }]);
    return `${id}/${type === "in" ? "i" : "x"}${extra.length}`;
  };
  return {
    shapes,
    draws: [
      { key: `${id}/x`, tool: "area", name: t("det.draw.subEx", { name }), color: color("ex"), add: add("ex") },
      ...(areas
        ? [
            {
              key: `${id}/i`,
              tool: "area" as const,
              name: t("det.draw.subIn", { name }),
              color: subColor(index),
              add: add("in"),
            },
          ]
        : []),
    ],
  };
}
