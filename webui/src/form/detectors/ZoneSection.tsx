import { useEffect, useRef } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { canDraw, type Settings } from "./family";
import { DrawButton, ShapeRows } from "./ShapeRows";
import { Help, Section } from "./rows";
import { swapAreas } from "./shapes";
import type { Frame, Shape } from "./useFrame";
import { Direction } from "./Conditions";
import { zoneModeOf, type ZoneMode } from "./zoneMode";
import { areasOf, polylineOf } from "./zones";

interface Props {
  settings: Settings;
  frame: Frame;
  shapes: readonly Shape[];
}
/** Зоны детектирования: что на кадре и чем рисовать. */
export function ZoneSection({ settings, frame, shapes }: Props) {
  const t = useT();
  const { family, values, has } = settings;
  const locked = !canDraw(settings);
  if (family === "visitors") return <VisitorSection settings={settings} frame={frame} shapes={shapes} />;
  const mode = zoneModeOf(settings);
  if (mode) return <ModeSection settings={settings} frame={frame} shapes={shapes} mode={mode} />;
  const line = polylineOf(values["zone"]) !== null;
  const noZone = family !== "linecross" && !areasOf(values).some((a) => a.type === "in");
  return (
    <Section title={t("det.zones")}>
      <ShapeRows
        frame={frame}
        shapes={shapes.filter((s) => s.look !== "cal")}
        locked={locked}
        about={({ look, meta }) => {
          if (look === "ex") return t("det.zone.exAbout");
          if (look === "line") return t("det.zone.lineAbout");
          return t(meta?.crossing ? "det.zone.crossAbout" : "det.zone.inAbout");
        }}
      />
      {noZone && <p className="sub">{t("det.zone.none")}</p>}
      {family === "linecross" && !line && <p className="sub">{t("det.zone.noLine")}</p>}
      {!locked && (
        <div className="dw-row">
          {family !== "linecross" && <DrawButton frame={frame} what="in" label={t("det.zone.addIn")} />}
          {has("extraZones") && <DrawButton frame={frame} what="ex" label={t("det.zone.addEx")} />}
          {family === "linecross" && (
            <DrawButton
              frame={frame}
              what="line"
              again={line}
              label={t(line ? "det.zone.lineAgain" : "det.zone.drawLine")}
            />
          )}
        </div>
      )}
    </Section>
  );
}

function VisitorSection({ settings, frame, shapes }: Props) {
  const t = useT();
  const { has } = settings;
  const locked = !canDraw(settings);
  const both = shapes.length === 2;
  return (
    <Section title={t("det.visit.areas")}>
      <ShapeRows
        frame={frame}
        shapes={shapes}
        locked={locked}
        about={({ key }) => t(key === "visit:1" ? "det.visit.out" : "det.visit.in")}
      />
      {has("zoneTo") && !both && <div className="nt dw-vc-n">{t("det.visit.needBoth")}</div>}
      {!locked && (
        <div className="dw-row">
          {([1, 2] as const)
            .filter((n) => (n === 1 || has("zoneTo")) && !shapes.some((s) => s.key === `visit:${n}`))
            .map((n) => (
              <DrawButton key={n} frame={frame} what={`visit:${n}`} label={t("det.visit.draw", { n })} />
            ))}
          <Button
            small
            disabled={!both}
            onClick={() => {
              swapAreas(settings);
              toast(t("det.visit.swapped"));
            }}
          >
            {t("det.visit.swap")}
          </Button>
        </div>
      )}
      <Help>{t("det.visit.help")}</Help>
    </Section>
  );
}

/** Зоны других видов: позы и остановка — зоны и исключения; драка — один прямоугольник;
 * нейроклассификатор — прямоугольники и многоугольники; запрещённое направление — линия, направление и область. */
function ModeSection({ settings, frame, shapes, mode }: Props & { mode: ZoneMode }) {
  const t = useT();
  const { values, has, set, open } = settings;
  const locked = !canDraw(settings);
  const areas = shapes.filter((s) => s.look === "in" || s.look === "ex");
  const line = polylineOf(values["zone"]);
  const noArea = !areas.some((s) => s.look === "in");
  // Единственная область-прямоугольник раскрыта сразу: поля углов не надо искать. Раскрывается один раз, закрыть её можно
  const only = mode.rect === "only" && areas.length === 1 ? (areas[0]?.key ?? null) : null;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!only || opened.current === only || frame.selected !== null) return;
    opened.current = only;
    frame.select(only);
  }, [only, frame]);
  return (
    <Section title={t(mode.title)}>
      <ShapeRows
        frame={frame}
        shapes={shapes.filter((s) => s.look !== "cal")}
        locked={locked}
        plain
        about={({ look, rect }) => {
          if (look === "ex") return t("det.zone.exAbout");
          if (look === "line") return t("det.zone.lineAbout");
          if (rect) return t("det.zm.rectAbout");
          return t(mode.rect === "pick" ? "det.zm.polygon" : "det.zone.inAbout");
        }}
      />
      {mode.line && has("direction") && (
        <Direction
          value={values["direction"]}
          line={line}
          help={t("det.zm.dirHelp")}
          disabled={!open("direction")}
          onChange={(v) => set("direction", v, "both")}
        />
      )}
      {mode.line && !line && <p className="sub">{t("det.zone.noLine")}</p>}
      {mode.rect === "pick" && !mode.one && !areas.length && <p className="sub">{t("det.zm.noAreas")}</p>}
      {(mode.one || mode.line) && noArea && <p className="sub">{t(mode.area ? "det.zm.noArea" : "det.zone.none")}</p>}
      {!mode.rect && !mode.line && !mode.one && !mode.exOnly && noArea && <p className="sub">{t("det.zone.none")}</p>}
      {!locked && (
        <div className="dw-row">
          {mode.rect === "only" && (
            <DrawButton frame={frame} what="in:rect" again label={t(noArea ? "det.zm.draw" : "det.zm.again")} />
          )}
          {mode.rect === "pick" && (
            <>
              <DrawButton frame={frame} what="in:rect" label={t("det.zm.rect")} />
              <DrawButton frame={frame} what="in:poly" label={t("det.zm.poly")} />
            </>
          )}
          {mode.line && (
            <DrawButton
              frame={frame}
              what="line"
              again={line !== null}
              label={t(line ? "det.zone.lineAgain" : "det.zone.drawLine")}
            />
          )}
          {mode.line && has("extraZones") && (
            <DrawButton frame={frame} what="in" again={!noArea} label={t(noArea ? "det.zm.add" : "det.zm.again")} />
          )}
          {!mode.rect && !mode.line && (
            <>
              {!mode.exOnly && <DrawButton frame={frame} what="in" label={t("det.zone.addIn")} />}
              {!mode.noEx && has("extraZones") && <DrawButton frame={frame} what="ex" label={t("det.zone.addEx")} />}
            </>
          )}
        </div>
      )}
      {mode.rect === "pick" && !mode.one && <Help>{t("det.zm.pickHelp")}</Help>}
    </Section>
  );
}
