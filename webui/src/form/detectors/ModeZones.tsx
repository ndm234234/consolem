import { useEffect, useId, useRef } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { closeArea } from "../frame/areas";
import { Direction } from "./Conditions";
import type { Settings } from "./family";
import { detectorShapes } from "./shapes";
import { limitsOf, useFrame, type Frame } from "./useFrame";
import { ZoneFrame } from "./ZoneFrame";
import { zoneModeOf } from "./zoneMode";
import { areasOf, polylineOf } from "./zones";

interface Props {
  camera: Unit;
  /** Настройки детектора, которого ещё нет: мастер пишет их в свой черновик */
  settings: Settings;
  frozen: boolean;
  hidden: boolean;
}
/** Зоны других видов в мастере «Добавить детекторы»: фигуры правит тот же редактор, что в окне детектора.
 * Драке — один прямоугольник, нейроклассификатору — прямоугольник или полигон,
 * запрещённому направлению — линия с направлением и по желанию область. */
export function ModeZones({ camera, settings, frozen, hidden }: Props) {
  const t = useT();
  const own = detectorShapes(settings, t);
  const frame = useFrame(own.shapes, own.draws);
  const mode = zoneModeOf(settings);
  const { values, has, set, locked } = settings;
  const line = polylineOf(values["zone"]);
  const area = areasOf(values, mode).length > 0;
  const drawn = line !== null || area;
  // Запрещённое направление: прямоугольник и полигон рисуют область — кнопки подписаны (прототип 152)
  const areaLabel = useId();
  // Встали на камеру без зоны — рисовать можно сразу: линию или прямоугольник
  const first = !mode || drawn || locked ? null : mode.line ? "line" : "in:rect";
  const started = useRef(false);
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    frame.start(first);
  }, [first, frame]);
  if (!mode) return null;
  const button = (what: string, label: MessageKey, described?: string) => (
    <Button
      small
      aria-describedby={described}
      primary={frame.draw?.key === what}
      disabled={locked}
      onClick={() => frame.start(frame.draw?.key === what ? null : what)}
    >
      {t(label)}
    </Button>
  );
  const clear = () => {
    frame.select(null);
    set("zone", undefined);
    if (has("extraZones")) set("extraZones", undefined);
    if (mode.line) set("direction", undefined);
  };
  return (
    <>
      <ZoneFrame camera={camera} frame={frame} frozen={frozen} hidden={hidden} locked={locked} />
      <div className="dc-z-acts">
        {mode.line && (
          <>
            {button("line", "det.wz.line")}
            <span className="dc-z-lab" id={areaLabel}>
              {t(area ? "det.zm.add" : "det.zm.areaOptional")}
            </span>
          </>
        )}
        {button("in:rect", "det.wz.rect", mode.line ? areaLabel : undefined)}
        {mode.rect !== "only" && button("in:poly", "det.wz.polygon", mode.line ? areaLabel : undefined)}
        {frame.draw?.key === "in:poly" && (
          <Button
            small
            disabled={frame.areas.started.length < 3}
            onClick={() => frame.apply(closeArea(frame.areas, limitsOf(frame.shapes)))}
          >
            {t("det.wz.closeShape")}
          </Button>
        )}
        <Button small disabled={!drawn || locked} onClick={clear}>
          {t("det.wz.clearZone")}
        </Button>
      </div>
      {mode.line && line && has("direction") && (
        <Direction
          value={values["direction"]}
          line={line}
          help={t("det.zm.dirHelp")}
          disabled={locked}
          onChange={(v) => set("direction", v, "both")}
        />
      )}
      <p className="sub">{t(hintOf(frame))}</p>
      {mode.line && <p className="sub dc-note">{t(area ? "det.zm.areaOnly" : "det.zm.optional")}</p>}
    </>
  );
}

function hintOf({ draw, areas, shapes, selected }: Frame): MessageKey {
  if (draw?.key === "in:poly" || (draw && areas.started.length > 0 && !areas.drag)) return "det.wz.drawPoints";
  if (draw?.key === "line") return "det.zm.hint.line";
  if (draw) return "det.zm.hint.rect";
  if (shapes.some((s) => s.key === selected && s.rect)) return "det.zm.hint.rectSel";
  return selected ? "det.hint.selected" : "det.hint.any";
}
