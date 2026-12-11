import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import { Direction } from "../../form/detectors/Conditions";
import { Help, NumberInput, NumberRow, SegRow, SwitchRow } from "../../form/detectors/rows";
import { extraFull, hasExclusions, type Sub, type SubRules } from "../../form/detectors/shapes";
import { DrawButton, ShapeRows } from "../../form/detectors/ShapeRows";
import type { Frame } from "../../form/detectors/useFrame";
import { isLine, lineOf } from "../../form/detectors/zones";
import type { FieldSchema } from "../../form/schema";
import { num } from "./SubParts";

interface Props {
  sub: Sub;
  frame: Frame;
  rules: SubRules;
  locked: boolean;
}
/** Области и исключения поддетектора: у линии и полосы — только исключения. */
export function SubAreas({ sub, frame, rules, locked }: Props) {
  const t = useT();
  const kind = sub.values["subdetectorKind"];
  const own = frame.shapes.filter((s) => s.owner === sub.id && (!isLine(kind) || s.look === "ex"));
  const extra = hasExclusions(kind, rules);
  if (isLine(kind) && !extra) return null;
  const multi = kind === "multi";
  const full = extraFull(sub, rules);
  const title = full && rules.max !== null ? t("det.sub.extraMax", { n: rules.max }) : undefined;
  const label = isLine(kind) ? "det.sub.exclusions" : kind === "a2a" || extra ? "det.sub.areas" : "det.sub.area";
  return (
    <div className="dw-f">
      <label>{t(label)}</label>
      <ShapeRows
        frame={frame}
        shapes={own}
        locked={locked}
        about={({ look }) => (look === "ex" ? t("det.sub.exAbout") : multi ? t("det.sub.counts") : "")}
      />
      {extra && !locked && (
        <div className="dw-row">
          {multi && (
            <DrawButton frame={frame} what={`${sub.id}/i`} label={t("det.zm.add")} disabled={full} title={title} />
          )}
          <DrawButton frame={frame} what={`${sub.id}/x`} label={t("det.zone.addEx")} disabled={full} title={title} />
        </div>
      )}
    </div>
  );
}

/** Линия и полоса: направление словами, ширина полосы, «Показывать линию в окне наблюдения». */
export function LineParts({
  sub: { values, set },
  schema,
  locked,
}: {
  sub: Sub;
  schema: FieldSchema;
  locked: boolean;
}) {
  const t = useT();
  const kind = values["subdetectorKind"];
  const fields = schema.properties ?? {};
  const has = (name: string) => fields[name] !== undefined && !fields[name]["x-hidden"];
  const line = lineOf(values["zone"]);
  const direction = (help: string) => (
    <Direction
      value={values["direction"]}
      line={line}
      help={help}
      disabled={locked}
      onChange={(v) => set("direction", v === "both" && kind === "stripe" ? undefined : v)}
    />
  );
  return (
    <>
      {kind === "stripe" ? (
        <>
          <div className="dw-f">
            <label>{t("det.sub.axis")}</label>
            <Help>{t("det.sub.axisHelp")}</Help>
          </div>
          {direction("")}
          {has("width") && (
            <NumberRow
              label={t("det.sub.width")}
              unit={t("det.sub.widthUnit")}
              help={t("det.sub.widthHelp")}
              min={fields["width"]?.minimum ?? 0}
              max={fields["width"]?.maximum ?? 100}
              step={0.5}
              disabled={locked}
              value={num(values["width"], 5)}
              onChange={(v) =>
                v !== undefined && set("width", Math.round(v * 2) / 2 === 5 ? undefined : Math.round(v * 2) / 2)
              }
            />
          )}
        </>
      ) : (
        direction(t("det.sub.lineHelp"))
      )}
      {has("showLine") && (
        <SwitchRow
          label={t("det.sub.showLine")}
          help={t("det.sub.showLineHelp")}
          apart
          on={values["showLine"] !== false}
          disabled={locked}
          onChange={(on) => set("showLine", on ? undefined : false)}
        />
      )}
    </>
  );
}

/** Направление перехода между областями. */
export function A2aDirection({ sub: { values, set }, locked }: { sub: Sub; locked: boolean }) {
  const t = useT();
  const value = values["direction"] === "ba" || values["direction"] === "both" ? values["direction"] : "ab";
  return (
    <SegRow
      label={t("det.direction")}
      help={t("det.sub.a2aDirHelp")}
      value={value}
      disabled={locked}
      options={[
        ["ab", t("det.sub.a2a.ab")],
        ["ba", t("det.sub.a2a.ba")],
        ["both", t("det.direction.both")],
      ]}
      onChange={(v) => set("direction", v === "ab" ? undefined : v)}
    />
  );
}

/** «Множество объектов»: в диапазоне или вне, от и до, пауза, кадры подряд. Пределы — схема и trackedObjectsMax детектора. */
export function MultiParts({
  sub: { values, set },
  schema,
  cap,
  locked,
}: {
  sub: Sub;
  schema: FieldSchema;
  cap: number | null;
  locked: boolean;
}) {
  const t = useT();
  const id = useId();
  const fields = schema.properties ?? {};
  const has = (name: string) => fields[name] !== undefined && !fields[name]["x-hidden"];
  const limit = (name: string, byDefault: number) => Math.min(fields[name]?.maximum ?? byDefault, cap ?? Infinity);
  const out = values["rangeMode"] === "out";
  const from = num(values["minObjects"], 1);
  const to = typeof values["maxObjects"] === "number" ? values["maxObjects"] : undefined;
  const bad = to !== undefined && from > to;
  const over = cap !== null && (from > cap || (to ?? 0) > cap);
  return (
    <>
      {has("rangeMode") && (
        <SegRow
          label={t("det.sub.range")}
          help={t(out ? "det.sub.rangeOutHelp" : "det.sub.rangeInHelp")}
          value={out ? "out" : "in"}
          disabled={locked}
          options={[
            ["in", t("det.sub.rangeIn")],
            ["out", t("det.sub.rangeOut")],
          ]}
          onChange={(v) => set("rangeMode", v === "out" ? v : undefined)}
        />
      )}
      <div className="dw-f dw-num">
        <span className="dw-in dw-range">
          <label htmlFor={id}>{t("det.sub.objFrom")}</label>
          <NumberInput
            id={id}
            label={t("det.sub.objFrom")}
            min={fields["minObjects"]?.minimum ?? 1}
            max={limit("minObjects", 100_000)}
            disabled={locked}
            value={from}
            onChange={(v) => v !== undefined && set("minObjects", v)}
          />
          <span>–</span>
          {has("maxObjects") && (
            <NumberInput
              label={t("det.sub.objTo")}
              min={fields["maxObjects"]?.minimum ?? 1}
              max={limit("maxObjects", 100_000)}
              empty
              disabled={locked}
              value={to}
              onChange={(v) => set("maxObjects", v)}
            />
          )}
        </span>
        {bad && (
          <div className="nt err dw-range-err" role="alert">
            {t("det.sub.rangeBad")}
          </div>
        )}
        {over && (
          <div className="nt dw-range-err" role="status">
            {t("det.sub.capFix", { n: cap })}
          </div>
        )}
      </div>
      {has("cooldownSec") && (
        <NumberRow
          label={t("det.sub.cooldown")}
          unit={t("det.sec")}
          help={t("det.sub.cooldownHelp")}
          min={fields["cooldownSec"]?.minimum ?? 0}
          max={fields["cooldownSec"]?.maximum ?? 86_400}
          disabled={locked}
          value={num(values["cooldownSec"], 1)}
          onChange={(v) => v !== undefined && set("cooldownSec", v === 1 ? undefined : v)}
        />
      )}
      {has("confirmFrames") && (
        <NumberRow
          label={t("det.sub.frames")}
          help={t("det.sub.framesHelp")}
          min={fields["confirmFrames"]?.minimum ?? 1}
          max={fields["confirmFrames"]?.maximum ?? 1000}
          disabled={locked}
          value={num(values["confirmFrames"], 1)}
          onChange={(v) => v !== undefined && set("confirmFrames", v === 1 ? undefined : v)}
        />
      )}
    </>
  );
}
