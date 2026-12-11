import { arrowStep, distance, nearSide, shift, type Point } from "./geometry";

type Area = readonly Point[];
/** area — протянуть прямоугольник или щёлкать многоугольник; line — протянуть;
 * polyline — протянуть или щёлкать ломаную; quad — четыре щелчка */
export type Tool = "poly" | "rect" | "area" | "line" | "polyline" | "quad";
export interface Limits {
  areas: number;
  points: number;
  /** Области, у которых число точек постоянно: линия, четырёхугольник */
  fixed?: readonly boolean[];
  /** Ломаные: точек — от двух, последняя с первой не соединена */
  open?: readonly boolean[];
  /** Кадр детектора: точка остаётся выбранной, щелчок мимо снимает выбор, Delete убирает точку, но не фигуру */
  zones?: boolean;
  /** Прямоугольники: угол тянут — фигура остаётся прямоугольником; точек не прибавить и не убрать */
  rects?: readonly boolean[];
}
/** Редактор областей на кадре: области и то, что делает мышь. */
export interface Areas {
  areas: readonly Area[];
  tool: Tool | null;
  /** Выбранная область и её точка */
  area: number | null;
  point: number | null;
  /** Начатая область: точки многоугольника или угол прямоугольника */
  started: Area;
  /** Курсор, пока область не закончена */
  cursor: Point | null;
  drag: { what: "point"; moved: boolean } | { what: "area"; from: Point; was: Area } | { what: "rect" } | null;
  /** Почему не вышло */
  refusal: "fewPoints" | "manyPoints" | "manyAreas" | null;
}
const CLOSE = 3;
const RECT_MIN = 0.01;
const fixed4 = (v: number) => Number(Math.min(1, Math.max(0, v)).toFixed(4));

/** Прямоугольник по осям: углы по порядку — левый верхний, правый верхний, правый нижний, левый нижний. */
export function rectPoints(points: Area): Point[] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}
/** Угол i тянут в точку q: противоположный угол стоит, соседние идут за ним. Сторона — не меньше 1 % кадра. */
export function rectCorner(points: Area, i: number, [qx, qy]: Point): Point[] {
  const o = points[(i + 2) % 4];
  if (!o || points.length !== 4) return [...points];
  const fit = (v: number, f: number) => fixed4(Math.abs(v - f) < RECT_MIN ? f + (v < f ? -RECT_MIN : RECT_MIN) : v);
  const [x, y] = [fit(qx, o[0]), fit(qy, o[1])];
  const next = [...points];
  next[i] = [x, y];
  // Чётный угол делит x с соседом по часовой, нечётный — y
  next[(i + 1) % 4] = i % 2 === 0 ? [o[0], y] : [x, o[1]];
  next[(i + 3) % 4] = i % 2 === 0 ? [x, o[1]] : [o[0], y];
  return next;
}
const MIN_SIDE = 0.02;

export const openAreas = (areas: readonly Area[]): Areas => ({
  areas,
  tool: null,
  area: null,
  point: null,
  started: [],
  cursor: null,
  drag: null,
  refusal: null,
});
const idle = (m: Areas): Areas => ({ ...m, tool: null, started: [], cursor: null, drag: null });
const replace = (m: Areas, index: number, area: Area): Areas => ({
  ...m,
  areas: m.areas.map((a, i) => (i === index ? area : a)),
});

/** Взять инструмент; тот же — положить. */
export const pickTool = (m: Areas, tool: Tool): Areas => ({
  ...idle(m),
  tool: m.tool === tool ? null : tool,
  area: null,
  point: null,
});
export const pickArea = (m: Areas, index: number): Areas => ({
  ...idle(m),
  area: m.area === index ? null : index,
  point: null,
});
export const removeArea = (m: Areas, index: number): Areas => ({
  ...idle(m),
  areas: m.areas.filter((_, i) => i !== index),
  area: null,
  point: null,
});
export const clearAreas = (m: Areas): Areas => ({ ...idle(m), areas: [], area: null, point: null });

function addArea(m: Areas, area: Area, limits: Limits): Areas {
  if (m.areas.length >= limits.areas) return { ...idle(m), refusal: "manyAreas" };
  return { ...idle(m), areas: [...m.areas, area], area: m.areas.length, point: null };
}
export function closeArea(m: Areas, limits: Limits): Areas {
  if ((m.tool !== "poly" && m.tool !== "area" && m.tool !== "polyline") || !m.started.length) return m;
  return m.started.length < (m.tool === "polyline" ? 2 : 3)
    ? { ...m, refusal: "fewPoints" }
    : addArea(m, m.started, limits);
}
function closeRect(m: Areas, [x, y]: Point, limits: Limits): Areas {
  const [from] = m.started;
  if (!from) return m;
  const [x0, x1] = [Math.min(from[0], x), Math.max(from[0], x)];
  const [y0, y1] = [Math.min(from[1], y), Math.max(from[1], y)];
  if (x1 - x0 < MIN_SIDE || y1 - y0 < MIN_SIDE) return { ...m, started: [], cursor: null, drag: null };
  return addArea(
    m,
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    limits,
  );
}
function addPoint(m: Areas, at: Point, limits: Limits): Areas {
  const [first] = m.started;
  const last = m.started.at(-1);
  if (first && m.tool !== "polyline" && m.started.length >= 3 && distance(at, first) <= CLOSE)
    return closeArea(m, limits);
  // Второй щелчок двойного
  if (last && distance(at, last) <= 1) return m;
  if (m.started.length >= limits.points) return { ...m, refusal: "manyPoints" };
  const started = [...m.started, at];
  return m.tool === "quad" && started.length === 4 ? addArea(m, started, limits) : { ...m, started };
}

/** Фигуры под мышью: «область», «область:точка», «область+сторона». */
function parseHit(hit: string | null) {
  const m = /^(\d+)(?:([:+])(\d+))?$/.exec(hit ?? "");
  return m ? { area: Number(m[1]), sign: m[2], at: Number(m[3]) } : null;
}

export function down(m: Areas, at: Point, hit: string | null, limits: Limits): Areas {
  if (m.tool === "poly" || m.tool === "quad" || ((m.tool === "area" || m.tool === "polyline") && m.started.length))
    return addPoint(m, at, limits);
  if (m.tool) return m.started.length ? closeRect(m, at, limits) : { ...m, started: [at], drag: { what: "rect" } };
  const on = parseHit(hit);
  const area = on && m.areas[on.area];
  if (!area) {
    const chosen = m.area === null ? undefined : m.areas[m.area];
    if (m.area === null || m.point === null || !chosen || limits.zones) return { ...m, area: null, point: null };
    // Точка без перетаскивания: щёлкнули её, потом новое место
    return {
      ...replace(
        m,
        m.area,
        chosen.map((p, i) => (i === m.point ? at : p)),
      ),
      point: null,
    };
  }
  if (on.sign === "+" && !limits.fixed?.[on.area] && !limits.rects?.[on.area])
    return {
      ...replace(m, on.area, area.toSpliced(on.at + 1, 0, at)),
      area: on.area,
      point: on.at + 1,
      drag: { what: "point", moved: true },
    };
  if (on.sign === ":") return { ...m, area: on.area, point: on.at, drag: { what: "point", moved: false } };
  const point = limits.zones && m.area === on.area ? m.point : null;
  return { ...m, area: on.area, point, drag: { what: "area", from: at, was: area } };
}

export function move(m: Areas, at: Point, limits?: Limits): Areas {
  if (m.started.length) return { ...m, cursor: at };
  const { drag } = m;
  const area = m.area === null ? undefined : m.areas[m.area];
  if (!drag || !area || m.area === null) return m;
  if (drag.what === "area") return replace(m, m.area, shift(drag.was, at[0] - drag.from[0], at[1] - drag.from[1]));
  if (drag.what !== "point") return m;
  const moved = limits?.rects?.[m.area]
    ? rectCorner(area, m.point ?? 0, at)
    : area.map((p, i) => (i === m.point ? at : p));
  return { ...replace(m, m.area, moved), drag: { what: "point", moved: true } };
}

export function up(m: Areas, limits: Limits): Areas {
  const { drag, cursor } = m;
  const [from] = m.started;
  // Щелчок без протяжки ставит первый угол, второй щелчок — противоположный
  if (drag?.what === "rect") {
    if (!from || !cursor || distance(from, cursor) <= 2)
      return { ...m, drag: null, ...(m.tool === "line" && { started: [], cursor: null }) };
    return m.tool === "line" || m.tool === "polyline"
      ? addArea(m, [from, cursor], limits)
      : closeRect(m, cursor, limits);
  }
  // Прямоугольник после протяжки угла: углы снова по порядку
  if (drag?.what === "point" && drag.moved && m.area !== null && limits.rects?.[m.area]) {
    const area = m.areas[m.area];
    return { ...(area ? replace(m, m.area, rectPoints(area)) : m), drag: null, point: null };
  }
  // У фигуры с постоянным числом точек выбирать точку незачем
  const keep = limits.zones && m.area !== null && !limits.fixed?.[m.area];
  return drag?.what === "point" && drag.moved && !keep ? { ...m, drag: null, point: null } : { ...m, drag: null };
}

function removePoint(m: Areas, index: number, point: number, { fixed, open, rects }: Limits): Areas {
  const area = m.areas[index];
  if (!area || fixed?.[index]) return m;
  // У прямоугольника четыре угла: точку не убрать
  if (rects?.[index]) return { ...m, area: index, refusal: "fewPoints" };
  if (area.length <= (open?.[index] ? 2 : 3)) return { ...m, area: index, refusal: "fewPoints" };
  return { ...replace(m, index, area.toSpliced(point, 1)), point: null };
}
/** Убрать последнюю точку начатой фигуры; у детектора точек нет — рисование кончено. */
function undoPoint(m: Areas, { zones }: Limits): Areas {
  const started = m.started.slice(0, -1);
  return zones && !started.length && (m.started.length > 0 || m.tool === "quad") ? idle(m) : { ...m, started };
}
/** Правый щелчок: убрать последнюю точку начатой области или точку под мышью; на стороне — добавить точку. */
export function context(m: Areas, hit: string | null, limits: Limits, at?: Point): Areas {
  if (m.tool) return m.tool === "rect" ? m : undoPoint(m, limits);
  const on = parseHit(hit);
  const area = on && m.areas[on.area];
  if (!area) return m;
  if (on.sign === ":") return removePoint(m, on.area, on.at, limits);
  const side = on.sign === "+" ? on.at : at ? nearSide(area, at, limits.open?.[on.area]) : null;
  if (!at || side === null || limits.fixed?.[on.area] || limits.rects?.[on.area]) return m;
  if (area.length >= limits.points) return { ...m, area: on.area, refusal: "manyPoints" };
  return { ...replace(m, on.area, area.toSpliced(side + 1, 0, at)), area: on.area, point: side + 1 };
}

/** Клавиша на кадре; null — не наша. */
export function key(m: Areas, name: string, shiftKey: boolean, limits: Limits): Areas | null {
  const erase = name === "Delete" || name === "Backspace";
  if (name === "Escape") {
    if (m.point !== null) return { ...m, point: null };
    return m.tool ? idle(m) : null;
  }
  if (m.started.length && m.tool !== "rect") {
    if (name === "Enter") return closeArea(m, limits);
    if (name === "Backspace") return undoPoint(m, limits);
  }
  const step = arrowStep(name, shiftKey);
  const area = m.area === null ? undefined : m.areas[m.area];
  // Стрелки на кадре никогда не уходят дереву: там они переключили бы камеру
  if (m.area === null || !area) return step ? m : null;
  if (erase && m.point !== null) return removePoint(m, m.area, m.point, limits);
  if (erase) return limits.zones ? null : removeArea(m, m.area);
  return step && replace(m, m.area, shift(area, ...step));
}
