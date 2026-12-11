import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Chevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { rectCorner } from "../frame/areas";
import { clamp, type Point } from "../frame/geometry";
import { ZoneForm } from "./ZoneForm";
import { NumberInput } from "./rows";
import { isFixed, POINTS_MAX, type Frame, type Shape } from "./useFrame";

interface Props {
  frame: Frame;
  shapes: readonly Shape[];
  locked: boolean;
  /** Пояснение фигуры */
  about: (shape: Shape) => string;
  /** Без передней стороны и пересечения границы: зоны других видов */
  plain?: boolean;
}
/** Строки зон: раскрытая показывает свои точки. */
export function ShapeRows({ frame, shapes, locked, about, plain = false }: Props) {
  const t = useT();
  return shapes.map((shape) => {
    const { key, color, points, remove } = shape;
    const name = shape.row ?? shape.name;
    const on = frame.selected === key;
    if (isFixed(shape))
      return (
        <div className="dw-ar" key={key}>
          <span className="tw" />
          <i className="dw-sw" style={{ background: color }} />
          <span>{t("det.zone.line")}</span>
          <span className="sub">{about(shape)}</span>
        </div>
      );
    return (
      <div key={key}>
        <div className={on ? "dw-ar sel" : "dw-ar"}>
          <button
            type="button"
            className="dw-ar-t"
            aria-expanded={on}
            title={t(on ? "det.zone.hidePoints" : "det.zone.showPoints")}
            onClick={() => frame.select(on ? null : key)}
          >
            <span className="tw">
              <Chevron open={on} />
            </span>
            <i className="dw-sw" style={{ background: color }} />
            <span className="dw-ar-n">{name}</span>
            <span className="sub">
              {[about(shape), !shape.rect && t("det.points", { n: points.length })].filter(Boolean).join(" · ")}
            </span>
          </button>
          {remove && !locked && (
            <Button
              small
              className="dw-del"
              aria-label={t("det.zone.remove", { name })}
              title={t("det.zone.delete")}
              onClick={remove}
            >
              <Icon name="trash" />
            </Button>
          )}
        </div>
        {on && shape.meta && (
          <ZoneForm meta={shape.meta} polygon={shape.look === "in" && !plain ? points.length : null} locked={locked} />
        )}
        {on &&
          (shape.rect ? (
            <CornerRows frame={frame} shape={shape} locked={locked} />
          ) : (
            <PointRows frame={frame} shape={shape} locked={locked} />
          ))}
      </div>
    );
  });
}

const percent = (v: number) => Math.round(v * 1000) / 10;
function PointRows({
  frame,
  shape: { key, points, set, open },
  locked,
}: {
  frame: Frame;
  shape: Shape;
  locked: boolean;
}) {
  const t = useT();
  const few = points.length <= (open ? 2 : 3);
  const add = () => {
    // После выбранной точки или последней; у линии за последней стороны нет
    const side = Math.min(frame.areas.point ?? points.length - 1, points.length - (open ? 2 : 1));
    const from = points[side] ?? [0, 0];
    const to = points[(side + 1) % points.length] ?? from;
    const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    set(points.toSpliced(side + 1, 0, middle));
    frame.select(key, side + 1);
  };
  return (
    <div className="dw-pts">
      {points.map((p, i) => (
        <div className={frame.areas.point === i ? "dw-pt sel" : "dw-pt"} key={i}>
          <button
            type="button"
            className="lk dw-pt-n"
            title={t("det.point.pick")}
            onClick={() => frame.select(key, frame.areas.point === i ? null : i)}
          >
            {i + 1}
          </button>
          {(["X", "Y"] as const).map((axis) => (
            <label key={axis}>
              {axis}{" "}
              <NumberInput
                label={t("det.point.axis", { n: i + 1, axis })}
                min={0}
                max={100}
                step={0.5}
                disabled={locked}
                value={percent(p[axis === "X" ? 0 : 1])}
                onChange={(n) => {
                  if (n === undefined) return;
                  set(points.with(i, axis === "X" ? [clamp(n / 100), p[1]] : [p[0], clamp(n / 100)]));
                  frame.select(key, i);
                }}
              />
            </label>
          ))}
          <span className="sub">{t("det.ofFrame")}</span>
          {!locked && (
            <Button
              small
              className="dw-del"
              aria-label={t("det.point.remove", { n: i + 1 })}
              title={few ? t(open ? "det.line.fewPoints" : "det.zone.fewPoints") : undefined}
              disabled={few}
              onClick={() => {
                set(points.toSpliced(i, 1));
                frame.select(key);
              }}
            >
              <Icon name="trash" />
            </Button>
          )}
        </div>
      ))}
      {!locked && (
        <div className="dw-row">
          <Button small disabled={points.length >= POINTS_MAX} onClick={add}>
            <Icon name="plus" />
            {t("det.point.add")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Углы прямоугольника: левый верхний и правый нижний; противоположный угол стоит. */
function CornerRows({ frame, shape: { key, points, set }, locked }: { frame: Frame; shape: Shape; locked: boolean }) {
  const t = useT();
  return (
    <div className="dw-pts">
      {([0, 2] as const).map((i) => {
        const p = points[i] ?? [0, 0];
        const corner = t(i === 0 ? "det.rect.topLeft" : "det.rect.bottomRight");
        return (
          <div className={frame.areas.point === i ? "dw-pt dw-pt-rc sel" : "dw-pt dw-pt-rc"} key={i}>
            <button
              type="button"
              className="lk dw-pt-n"
              title={t("det.rect.pick")}
              onClick={() => frame.select(key, frame.areas.point === i ? null : i)}
            >
              {corner}
            </button>
            {(["X", "Y"] as const).map((axis) => (
              <label key={axis}>
                {axis}{" "}
                <NumberInput
                  label={t("det.rect.axis", { corner, axis })}
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={locked}
                  value={percent(p[axis === "X" ? 0 : 1])}
                  onChange={(n) => {
                    if (n === undefined) return;
                    const at: Point = axis === "X" ? [clamp(n / 100), p[1]] : [p[0], clamp(n / 100)];
                    set(rectCorner(points, i, at));
                    frame.select(key, i);
                  }}
                />
              </label>
            ))}
            <span className="sub">{t("det.ofFrame")}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Кнопка «нарисовать». */
interface DrawProps {
  frame: Frame;
  what: string;
  label: string;
  /** Фигура уже есть: рисуют заново */
  again?: boolean;
  disabled?: boolean;
  /** Почему нельзя */
  title?: string | undefined;
}
export function DrawButton({ frame, what, label, again = false, disabled = false, title }: DrawProps) {
  const on = frame.draw?.key === what;
  return (
    <Button
      small
      disabled={disabled}
      title={title}
      className={on && what.endsWith("/x") ? "on" : ""}
      aria-pressed={on}
      onClick={() => frame.start(on ? null : what)}
    >
      {!again && <Icon name="plus" />}
      {label}
    </Button>
  );
}
