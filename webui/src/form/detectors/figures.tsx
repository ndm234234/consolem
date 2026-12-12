import type { CSSProperties } from "react";
import type { Areas } from "../frame/areas";
import { HEIGHT, WIDTH, type Point } from "../frame/geometry";
import { arrow, PointNumbers, ZoneMarks, type XY } from "./zoneMarks";
import { isFixed, POINTS_MAX, type Shape } from "./useFrame";

type Points = readonly Point[];
const svg = ([x, y]: Point) => `${(x * WIDTH).toFixed(1)},${(y * HEIGHT).toFixed(1)}`;
const tint = (color: string) => ({ "--c": color }) as CSSProperties;
const LOOK = { in: "dw-a", ex: "dw-a ex", s2: "dw-a s2", cal: "dw-cal", sub: "dw-sa", mask: "dw-sa mask", line: "" };

interface FigureProps {
  shape: Shape;
  /** Узор исключения */
  hatch: string;
  index?: number;
  pale?: boolean;
  /** Бледная, но на её чип навели */
  lit?: boolean;
  selected?: boolean;
  /** Фигура открытого поддетектора: сплошная и ярче, как .sel старой; выбранная — ещё и толще (.zf) */
  open?: boolean;
  point?: number | null;
  handles?: boolean;
  /** Без «+» на линии: в мастере линия — два конца, как у редактора старой (noMid) */
  noMid?: boolean;
}
export function Figure(props: FigureProps) {
  const { shape, hatch, index, pale = false, lit = false, selected = false, open = false } = props;
  const { point = null, handles = false } = props;
  const { points, color, look, name } = shape;
  if (look === "line") return <Line {...props} />;
  const first = points[0] ?? [0, 0];
  const top = points.reduce<Point>((m, p) => (p[1] < m[1] || (p[1] === m[1] && p[0] < m[0]) ? p : m), first);
  const isSub = look === "sub" || look === "mask";
  const label = isSub
    ? { x: first[0] * WIDTH + 1, y: first[1] * HEIGHT - 1.2 }
    : { x: top[0] * WIDTH + 1.5, y: top[1] * HEIGHT + 4 };
  return (
    <g style={tint(color)}>
      <polygon
        className={[
          LOOK[look],
          ...(isSub ? [open && "sel", selected && "zf"] : [selected && "sel"]),
          pale && "dim",
          lit && "hov",
        ]
          .filter(Boolean)
          .join(" ")}
        style={look === "ex" ? { fill: `url(#${hatch})` } : undefined}
        data-hit={index}
        points={points.map(svg).join(" ")}
      />
      {!pale && (
        <text className="dw-tx" {...label} style={isSub || look === "cal" ? { fill: color } : undefined}>
          {name}
        </text>
      )}
      {!pale && look === "in" && shape.meta && <ZoneMarks points={points} meta={shape.meta} color={color} />}
      {handles && selected && !isFixed(shape) && !shape.rect && points.length < POINTS_MAX && (
        <Sides points={points} index={index} />
      )}
      {handles && <Handles points={points} index={index} point={point} r={isSub ? 1.5 : 1.7} />}
      {handles && selected && shape.meta && !shape.rect && <PointNumbers points={points} />}
    </g>
  );
}

interface HandlesProps {
  points: Points;
  index: number | undefined;
  point: number | null;
  r?: number;
}
function Handles({ points, index, point, r = 1.7 }: HandlesProps) {
  return points.map((p, i) => (
    <circle
      key={i}
      className={point === i ? "dw-hd on" : "dw-hd"}
      data-hit={`${index}:${i}`}
      cx={p[0] * WIDTH}
      cy={p[1] * HEIGHT}
      r={point === i ? r + 0.6 : r}
    />
  ));
}
/** «+» на сторонах. */
function Sides({ points, index, open }: { points: Points; index: number | undefined; open?: boolean }) {
  return points.slice(0, open ? -1 : undefined).map((p, i) => {
    const next = points[(i + 1) % points.length] ?? p;
    const x = ((p[0] + next[0]) / 2) * WIDTH;
    const y = ((p[1] + next[1]) / 2) * HEIGHT;
    return (
      <g key={i} className="dw-mid">
        <circle data-hit={`${index}+${i}`} cx={x} cy={y} r="1.3" />
        <path d={`M${x - 0.75} ${y}h1.5M${x} ${y - 0.75}v1.5`} />
      </g>
    );
  });
}

/** Линия: у каждого отрезка — с какой стороны A, с какой B и куда ждут объект. */
function Line(props: FigureProps) {
  const { shape, index, pale = false, lit = false, selected = false, point = null, handles = false, noMid } = props;
  const { points, color, name, open = false } = shape;
  const last = points.at(-1);
  if (!last) return null;
  const chosen = open && selected;
  return (
    <g style={tint(color)} className={pale ? (lit ? "dim hov" : "dim") : undefined}>
      {shape.band !== undefined && <Band points={points} width={shape.band} pale={pale} />}
      <polyline
        className={chosen ? "dw-l sel" : "dw-l"}
        data-hit={index}
        points={points.map(svg).join(" ")}
        fill="none"
        stroke={color}
      />
      {!pale &&
        points.slice(0, -1).map((from, i) => <Segment key={i} shape={shape} from={from} to={points[i + 1] ?? from} />)}
      {!pale && (
        <text className="dw-tx" x={last[0] * WIDTH + 1.5} y={last[1] * HEIGHT - 1}>
          {name}
        </text>
      )}
      {handles && chosen && !noMid && points.length < POINTS_MAX && <Sides points={points} index={index} open />}
      {handles && <Handles points={points} index={index} point={point} />}
    </g>
  );
}

/** Полоса вокруг оси: по половине ширины с каждой стороны; мышь проходит сквозь неё. */
function Band({ points, width, pale }: { points: Points; width: number; pale: boolean }) {
  const [a, b] = points;
  if (!a || !b) return null;
  const [ax, ay, bx, by] = [a[0] * WIDTH, a[1] * HEIGHT, b[0] * WIDTH, b[1] * HEIGHT];
  const length = Math.hypot(bx - ax, by - ay) || 1;
  const half = ((Math.max(0, width) / 100) * HEIGHT) / 2;
  const [nx, ny] = [(-(by - ay) / length) * half, ((bx - ax) / length) * half];
  const corners = [
    [ax + nx, ay + ny],
    [bx + nx, by + ny],
    [bx - nx, by - ny],
    [ax - nx, ay - ny],
  ];
  return (
    <polygon
      className={pale ? "dw-sa dw-band dim" : "dw-sa dw-band"}
      pointerEvents="none"
      points={corners.map(([x, y]) => `${(x ?? 0).toFixed(1)},${(y ?? 0).toFixed(1)}`).join(" ")}
    />
  );
}

function Segment({ shape, from, to }: { shape: Shape; from: Point; to: Point }) {
  const { points, color, direction = "both" } = shape;
  const [x1, y1, x2, y2] = [from[0] * WIDTH, from[1] * HEIGHT, to[0] * WIDTH, to[1] * HEIGHT];
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [nx, ny] = [(y1 - y2) / length, (x2 - x1) / length];
  // Стрелка короткого отрезка ломаной короче
  const reach = points.length > 2 ? Math.min(7, length * 0.8) : 7;
  // Точка на стрелке поперёк линии, far единиц от середины
  const across = (far: number): XY => [(x1 + x2) / 2 + nx * far, (y1 + y2) / 2 + ny * far];
  const [start, end, a, b] = [across(-reach), across(reach), across(-reach - 3), across(reach + 3)];
  const heads = [direction !== "ba" && arrow(start, end), direction !== "ab" && arrow(end, start)];
  return (
    <>
      <g pointerEvents="none" fill="none" stroke={color} strokeWidth=".9">
        <path d={`M${start.join(" ")}L${end.join(" ")}`} strokeDasharray="1.5 1" />
        <path d={heads.filter(Boolean).join("")} />
      </g>
      {(
        [
          ["A", a],
          ["B", b],
        ] as const
      ).map(([side, [x, y]]) => (
        <text key={side} className="dw-tx" x={x} y={y + 1} textAnchor="middle">
          {side}
        </text>
      ))}
    </>
  );
}

/** Начатая фигура. */
export function Started({ areas: { tool, started, cursor, drag }, color }: { areas: Areas; color: string }) {
  const [from] = started;
  if (!from) return null;
  const rect = drag?.what === "rect" && tool !== "line" && tool !== "polyline" && cursor;
  const path = cursor ? [...started, cursor] : started;
  const shown: Points = rect ? [from, [cursor[0], from[1]], cursor, [from[0], cursor[1]], from] : path;
  return (
    <g style={tint(color)} pointerEvents="none">
      <polyline className="dw-pl" points={shown.map(svg).join(" ")} />
      {!rect &&
        started.map((p, i) => {
          const closes = i === 0 && started.length >= 3 && tool === "area";
          return (
            <circle
              key={i}
              className={closes ? "dw-pd first" : "dw-pd"}
              cx={p[0] * WIDTH}
              cy={p[1] * HEIGHT}
              r={closes ? 2.2 : 1.3}
            />
          );
        })}
    </g>
  );
}

interface SizeBoxProps {
  part: "min" | "max";
  size: readonly [number, number];
  /** Середина низа */
  at: Point;
  label: string;
}
export function SizeBox({ part, size, at, label }: SizeBoxProps) {
  const [w, h] = [size[0] * WIDTH, size[1] * HEIGHT];
  const [x, y] = [at[0] * WIDTH - w / 2, at[1] * HEIGHT - h];
  return (
    <>
      <rect className="dw-sz" data-hit={`size-${part}`} x={x} y={y} width={w} height={h} />
      <text className="dw-tx" x={x + 1} y={y - 1.2}>
        {label}
      </text>
      <circle className="dw-hd" data-hit={`size-${part}:`} cx={x + w} cy={y} r="1.7" style={tint("#fde047")} />
    </>
  );
}

/** Переход между областями: пунктир от центра области 1 к центру области 2 и наконечники по направлению; мышь не ловит
 * (старая dwA2aSvg). */
export function Toward({ from, to }: { from: Shape; to: Shape }) {
  const mid = (points: Points): XY => [
    (points.reduce((m, p) => m + p[0], 0) / (points.length || 1)) * WIDTH,
    (points.reduce((m, p) => m + p[1], 0) / (points.length || 1)) * HEIGHT,
  ];
  const [a, b] = [mid(from.points), mid(to.points)];
  const head = (p: XY, q: XY) => {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [ux, uy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
    const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    return `M${at(q[0] - ux * 3 - uy * 2, q[1] - uy * 3 + ux * 2)} L${at(q[0], q[1])} L${at(q[0] - ux * 3 + uy * 2, q[1] - uy * 3 - ux * 2)}`;
  };
  const way = from.direction;
  const line = { stroke: from.color, strokeWidth: 0.9, fill: "none" } as const;
  return (
    <g className="dw-a2a" pointerEvents="none">
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...line} strokeDasharray="1.5 1" />
      {way !== "ba" && <path d={head(a, b)} {...line} />}
      {way !== "ab" && <path d={head(b, a)} {...line} />}
    </g>
  );
}
