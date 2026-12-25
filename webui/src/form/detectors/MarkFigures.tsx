import type { CSSProperties } from "react";
import { useT } from "../../core/i18n/I18n";
import { HEIGHT, WIDTH, type Point } from "../frame/geometry";
import type { Settings } from "./family";
import {
  canMove,
  gaugeOf,
  hasHuman,
  hasRods,
  humanOf,
  levelOf,
  peopleOf,
  rodsOf,
  type Gauge,
  type Human,
  type PeopleZone,
  type Rod,
} from "./marks";
import type { Marks } from "./useMarks";

const X = (p: Point) => p[0] * WIDTH;
const Y = (p: Point) => p[1] * HEIGHT;
const ends = (p: Point, q: Point) => ({ x1: X(p), y1: Y(p), x2: X(q), y2: Y(q) });
const [CAL, LN, IN, S2, EX] = ["var(--dw-cal)", "var(--dw-ln)", "var(--dw-in)", "var(--dw-s2)", "var(--dw-ex)"];

interface Props {
  settings: Settings;
  marks: Marks;
  handles: boolean;
}
/** Рейки, рамка человека, сектора счётчика людей, шкала уровня воды. */
export function MarkFigures({ settings, marks: { selected, humanAt }, handles }: Props) {
  const { values, family } = settings;
  const human = hasHuman(settings) ? humanOf(values) : null;
  const people = family === "people" ? peopleOf(values) : null;
  const gauge = family === "water" ? gaugeOf(values) : null;
  const common = (kind: string) => ({ selected, handles: handles && canMove(settings, kind) });
  return (
    <>
      {hasRods(settings) &&
        rodsOf(values).map((rod, i) => <RodFigure key={i} rod={rod} index={i} {...common("rod")} />)}
      {human && <HumanFigure size={human} at={humanAt} handles={common("human").handles} />}
      {people && <PeopleFigure zone={people} {...common("people")} />}
      {gauge && <GaugeFigure gauge={gauge} {...common("water")} />}
    </>
  );
}

interface FigureProps {
  selected: string | null;
  handles: boolean;
}
interface HandleProps {
  hit: string;
  /** Точка рисунка */
  x: number;
  y: number;
  color: string | undefined;
  title: string;
}
function Handle({ hit, x, y, color, title }: HandleProps) {
  return (
    <circle className="dw-hd" data-hit={hit} cx={x} cy={y} r="1.7" style={{ "--c": color } as CSSProperties}>
      <title>{title}</title>
    </circle>
  );
}
interface LabelProps {
  at: Point;
  text: string;
  color: string | undefined;
  end?: boolean;
}
function Label({ at, text, color, end = false }: LabelProps) {
  return (
    <text className="dw-tx" x={X(at)} y={Y(at)} textAnchor={end ? "end" : undefined} style={{ fill: color }}>
      {text}
    </text>
  );
}

function RodFigure({ rod, index, selected, handles }: FigureProps & { rod: Rod; index: number }) {
  const t = useT();
  const key = `rod:${index}`;
  const [base, { 1: y }] = rod.points;
  const top: Point = [base[0], y];
  return (
    <>
      <line className={selected === key ? "dw-rod sel" : "dw-rod"} data-hit={key} {...ends(base, top)} />
      <line className="dw-rod-t" x1={X(base) - 1.6} y1={Y(base)} x2={X(base) + 1.6} y2={Y(base)} />
      <Label
        at={[base[0] + 0.012, y + 0.04]}
        text={t("det.rod.mark", { n: index + 1, height: String(rod.heightM) })}
        color={CAL}
      />
      {handles && (
        <>
          <Handle hit={`${key}:0`} x={X(base)} y={Y(base)} color={CAL} title={t("det.rod.base")} />
          <Handle hit={`${key}:1`} x={X(top)} y={Y(top)} color={CAL} title={t("det.rod.top")} />
        </>
      )}
    </>
  );
}

function HumanFigure({ size: [w, h], at, handles }: { size: Human; at: Point; handles: boolean }) {
  const t = useT();
  const [x, y] = [at[0] - w / 2, at[1] - h];
  return (
    <>
      <rect className="dw-hs" data-hit="human" x={x * WIDTH} y={y * HEIGHT} width={w * WIDTH} height={h * HEIGHT} />
      <Label at={[x, y - 0.015]} text={t("det.human.mark")} color={LN} />
      {handles && <Handle hit="human:c" x={(x + w) * WIDTH} y={y * HEIGHT} color={LN} title={t("det.human.corner")} />}
    </>
  );
}

function PeopleFigure({ zone: { rect, entryDeg }, selected, handles }: FigureProps & { zone: PeopleZone }) {
  const t = useT();
  const [[x0, y0], [x1, y1]] = rect;
  const [w, h] = [Math.abs(x1 - x0) * WIDTH, Math.abs(y1 - y0) * HEIGHT];
  const [left, top] = [Math.min(x0, x1), Math.min(y0, y1)];
  const [cx, cy] = [left * WIDTH + w / 2, top * HEIGHT + h / 2];
  const radius = Math.min(w, h) * 0.46;
  const ray = (angle: number, far = radius) => {
    const a = (angle * Math.PI) / 180;
    return { x: cx + far * Math.sin(a), y: cy - far * Math.cos(a) };
  };
  const [a0, a1] = entryDeg;
  const sector = (from: number, to: number, what: "in" | "out") => {
    const turn = (to - from + 360) % 360 || 360;
    const [p, q, m] = [ray(from), ray(to), ray(from + turn / 2, radius * 0.6)];
    const arc = `A${radius} ${radius} 0 ${turn > 180 ? 1 : 0} 1 ${q.x} ${q.y}`;
    return (
      <>
        <path className={`dw-pcs ${what}`} d={`M${cx} ${cy}L${p.x} ${p.y}${arc}Z`} />
        <text className="dw-tx dw-pct" x={m.x} y={m.y + 1} textAnchor="middle">
          {t(`det.people.mark.${what}`)}
        </text>
      </>
    );
  };
  return (
    <>
      <rect
        className={selected === "people" ? "dw-pcr sel" : "dw-pcr"}
        data-hit="people"
        x={left * WIDTH}
        y={top * HEIGHT}
        width={w}
        height={h}
      />
      {sector(a0, a1, "in")}
      {sector(a1, a0, "out")}
      {entryDeg.map((angle, i) => {
        const { x, y } = ray(angle);
        return (
          <g key={i}>
            <line className="dw-pcl" x1={cx} y1={cy} x2={x} y2={y} />
            {handles && (
              <Handle hit={`people:a${i}`} x={x} y={y} color={LN} title={t("det.people.rayAt", { n: i + 1, angle })} />
            )}
          </g>
        );
      })}
      <Label at={[left, top - 0.015]} text={t("det.people.mark")} color={IN} />
      {handles &&
        rect.map((p, i) => (
          <Handle key={i} hit={`people:c${i}`} x={X(p)} y={Y(p)} color={IN} title={t("det.people.corner")} />
        ))}
    </>
  );
}

const between = (p: Point, q: Point, k: number): Point => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];

function GaugeFigure({ gauge, selected, handles }: FigureProps & { gauge: Gauge }) {
  const t = useT();
  const [p0 = [0, 0], p1 = p0, p2 = p0, p3 = p0] = gauge.scale;
  const lines = [
    { part: "eventLine", look: "ev", color: EX },
    { part: "warningLine", look: "warn", color: S2 },
  ] as const;
  const sel = (look: string, key: string) => (selected === key ? `${look} sel` : look);
  return (
    <>
      <polygon
        className={sel("dw-wls", "water:scale")}
        data-hit="water:scale"
        points={gauge.scale.map((p) => `${X(p)},${Y(p)}`).join(" ")}
      />
      {Array.from({ length: 11 }, (_, i) => {
        const left = between(p0, p3, i / 10);
        const right = between(left, between(p1, p2, i / 10), i % 5 ? 0.35 : 0.7);
        return <line key={i} className="dw-wlk" {...ends(left, right)} />;
      })}
      <Label at={[p0[0], p0[1] - 0.015]} text={t("det.water.scale")} color={CAL} />
      {lines.map(({ part, look, color }) => {
        const [a, b] = gauge[part];
        return (
          <g key={part}>
            <line className={sel(`dw-wll ${look}`, `water:${part}`)} data-hit={`water:${part}`} {...ends(a, b)} />
            <Label
              end
              at={[Math.min(a[0], b[0]) - 0.01, (a[1] + b[1]) / 2 + 0.012]}
              text={t(`det.water.mark.${part}`, { level: String(levelOf(gauge, [a, b]) ?? "—") })}
              color={color}
            />
          </g>
        );
      })}
      {handles &&
        gauge.scale.map((p, i) => (
          <Handle key={i} hit={`water:scale:${i}`} x={X(p)} y={Y(p)} color={CAL} title={t("det.water.corner")} />
        ))}
      {handles &&
        lines.flatMap(({ part, color }) =>
          gauge[part].map((p, i) => (
            <Handle
              key={`${part}${i}`}
              hit={`water:${part}:${i}`}
              x={X(p)}
              y={Y(p)}
              color={color}
              title={t(`det.water.end.${part}`)}
            />
          )),
        )}
    </>
  );
}
