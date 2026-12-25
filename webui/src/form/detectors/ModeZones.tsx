import { useEffect, useId, useRef, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { closeArea } from "../frame/areas";
import { Direction } from "./Conditions";
import { canDraw, type Settings } from "./family";
import { detectorShapes, wizardZoneShapes } from "./shapes";
import { limitsOf, useFrame, type Frame } from "./useFrame";
import { zoneOf, zoneText } from "./wizard/zone";
/** Как смотрят на кадр мастера: это одно на все камеры. */
export interface Look {
  frozen: boolean;
  hidden: boolean;
}
import { ZoneFrame } from "./ZoneFrame";
import { wizardModeOf } from "./zoneMode";
import { areasOf, polylineOf, type Area } from "./zones";

interface Props {
  camera: Unit;
  /** Настройки детектора, которого ещё нет: мастер пишет их в свой черновик */
  settings: Settings;
  /** Стоп-кадр и скрытая зона — одни на все камеры мастера */
  look: Look;
  onLook: (look: Look) => void;
  /** Под кадром, над кнопками: «нужна линия» */
  note?: ReactNode;
  /** Кнопки мастера в конце ряда: «Такую же остальным», «Следующая камера» */
  acts?: ReactNode;
}
/** Зоны в мастере «Добавить детекторы»: фигуры правит тот же редактор, что в окне детектора, у всех видов, как в
 * мастере старой (dcShapes). Детектору линии — линия, драке — один прямоугольник, нейроклассификатору — прямоугольник
 * или полигон, запрещённому направлению — линия с направлением и по желанию область, остальным — одна зона:
 * прямоугольник или полигон. */
export function ModeZones({ camera, settings, look, onLook, note, acts }: Props) {
  const t = useT();
  const { values, family, has, set } = settings;
  const locked = !canDraw(settings);
  const zoned = has("zone");
  const mode = zoned ? wizardModeOf(settings) : null;
  const linecross = zoned && family === "linecross";
  // Свои фигуры — у видов с режимом окна (у них области); одна зона мастера — у остальных
  const own = !zoned
    ? { shapes: [], draws: [] }
    : mode && !mode.area
      ? wizardZoneShapes(settings, t, mode)
      : detectorShapes(settings, t);
  const frame = useFrame(own.shapes, own.draws);
  const line = polylineOf(values["zone"]);
  const areas = zoned && !linecross ? areasOf(values, mode) : [];
  const area = areas.length > 0;
  const drawn = line !== null || area;
  const withLine = linecross || mode?.line === true;
  // Запрещённое направление: прямоугольник и полигон рисуют область — кнопки подписаны (прототип 152)
  const areaLabel = useId();
  // Встали на камеру без зоны — рисовать можно сразу: линию или прямоугольник
  const first = !zoned || drawn || locked ? null : withLine ? "line" : "in:rect";
  const started = useRef(false);
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    frame.start(first);
  }, [first, frame]);
  // Тот же выбор ещё раз выключает рисование, только если фигура уже есть: без фигуры выключать нечего
  const button = (what: string, label: MessageKey, described?: string) => (
    <Button
      small
      aria-describedby={described}
      primary={frame.draw?.key === what}
      disabled={locked}
      onClick={() => frame.start(frame.draw?.key === what && (what === "line" ? line : area) ? null : what)}
    >
      {t(label)}
    </Button>
  );
  const clear = () => {
    frame.select(null);
    set("zone", undefined);
    if (has("extraZones")) set("extraZones", undefined);
    if (mode?.line) set("direction", undefined);
  };
  const zoneWords = mode?.line
    ? area
      ? t(line ? "det.zm.lineArea" : "det.zm.add")
      : line
        ? t("det.wz.line")
        : t("det.wz.whole")
    : zoneText(zoneOf(values["zone"]), t);
  // Пока рисуют, зону не скрыть
  const hidden = look.hidden && !frame.draw;
  return (
    <>
      <div className="dc-z-frz">
        <Button
          small
          className={look.frozen ? "on" : ""}
          aria-pressed={look.frozen}
          title={t(look.frozen ? "det.frame.resumeHint" : "det.frame.freezeHint")}
          onClick={() => onLook({ ...look, frozen: !look.frozen })}
        >
          <Icon name={look.frozen ? "play" : "pause"} size={14} />
          {t(look.frozen ? "det.frame.resume" : "det.frame.freeze")}
        </Button>
        <Button
          small
          className={hidden ? "on" : ""}
          aria-pressed={hidden}
          disabled={!!frame.draw}
          title={t(frame.draw ? "det.wz.hideBusy" : "det.wz.hideHint")}
          onClick={() => onLook({ ...look, hidden: !look.hidden })}
        >
          <Icon name={hidden ? "eye" : "eye-off"} size={14} />
          {t(hidden ? "det.wz.showZone" : "det.wz.hideZone")}
        </Button>
      </div>
      <ZoneFrame camera={camera} frame={frame} frozen={look.frozen} hidden={hidden} locked={locked} framed />
      {note}
      <div className="dc-z-acts">
        {zoned && withLine && button("line", "det.wz.line")}
        {mode?.line && (
          <span className="dc-z-lab" id={areaLabel}>
            {t(area ? "det.zm.add" : "det.zm.areaOptional")}
          </span>
        )}
        {zoned && !linecross && button("in:rect", "det.wz.rect", mode?.line ? areaLabel : undefined)}
        {zoned &&
          !linecross &&
          mode?.rect !== "only" &&
          button("in:poly", "det.wz.polygon", mode?.line ? areaLabel : undefined)}
        {frame.draw?.key === "in:poly" && (
          <Button
            small
            disabled={frame.areas.started.length < 3}
            onClick={() => frame.apply(closeArea(frame.areas, limitsOf(frame.shapes)))}
          >
            {t("det.wz.closeShape")}
          </Button>
        )}
        {zoned && (
          <Button small disabled={!drawn || locked} onClick={clear}>
            {t("det.wz.clearZone")}
          </Button>
        )}
        <span className="tfoot-gap" />
        {acts}
      </div>
      {mode?.line && line && has("direction") && (
        <Direction
          value={values["direction"]}
          line={line}
          help={t("det.zm.dirHelp")}
          disabled={locked}
          onChange={(v) => set("direction", v, "both")}
        />
      )}
      <p className="sub">{zoned ? hintOf(frame, zoneWords, line !== null, areas, t) : t("det.hint.other")}</p>
      {mode?.line && <p className="sub dc-note">{t(area ? "det.zm.areaOnly" : "det.zm.optional")}</p>}
    </>
  );
}

/** Подсказка под кадром, как в мастере старой: что рисуют сейчас, иначе — какая зона и как её править. */
function hintOf(
  { draw }: Frame,
  zone: string,
  line: boolean,
  areas: readonly Area[],
  t: ReturnType<typeof useT>,
): string {
  if (draw?.key === "in:poly") return t("det.wz.drawPoints");
  if (draw?.key === "line") return t("det.zm.hint.line");
  if (draw) return t("det.zm.hint.rect");
  const how: MessageKey | null = areas.some((a) => !a.rect)
    ? "det.hint.selected"
    : areas.length
      ? "det.zm.hint.rectSel"
      : line
        ? "det.wz.lineEdit"
        : null;
  return how ? t("det.wz.zoneHow", { zone, how: t(how) }) : t("det.wz.zoneIs", { zone });
}
