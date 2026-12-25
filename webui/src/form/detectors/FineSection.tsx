import { useId, useState } from "react";
import { same } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { canDraw, fineFields, type FineField, type Settings } from "./family";
import { Help, NumberInput, NumberRow, SwitchRow } from "./rows";
import { DrawButton } from "./ShapeRows";
import type { Frame } from "./useFrame";
import { useHalf, type PairValue } from "./useHalf";
import { pointsOf } from "./zones";

const OPEN = "cfg.dwFineOpen";
const HELP: Record<string, MessageKey> = {
  stream: "det.fine.stream",
  analysisFps: "det.fine.analysisFps",
  alarmEndSec: "det.fine.alarmEndSec",
  frameWidth: "det.fine.frameWidth",
  cameraPosition: "det.fine.cameraPosition",
  detectUnattendedObjects: "det.fine.unattended",
  autoSensitivity: "det.fine.autoSensitivity",
  abandonedSensitivity: "det.fine.abandonedSensitivity",
  longTimeUnattended: "det.fine.longUnattended",
  longTimeIdleSec: "det.fine.longIdle",
  objectSpeed: "det.fine.objectSpeed",
  minTriggers: "det.fine.minTriggers",
  scanWindow: "det.fine.scanWindow",
  similarSearch: "det.fine.similarSearch",
  speedCalibArea: "det.fine.speedCalib",
};
const UNIT: Record<string, MessageKey> = {
  analysisFps: "det.fps",
  alarmEndSec: "det.sec",
  longTimeIdleSec: "det.sec",
  minTriggers: "det.times",
  similarTrackSec: "det.sec",
  objectSpeed: "det.speedUnit",
};

/** Тонкая настройка: свёрнута, число изменённых полей видно и так. */
export function FineSection({ settings, frame, title }: { settings: Settings; frame: Frame | null; title: string }) {
  const t = useT();
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN) === "1");
  // Калибровку рисуют на кадре детектора; у мастера своего кадра для неё нет
  const fields = fineFields(settings).filter((f) => f.type !== "quad" || frame);
  if (!fields.length) return null;
  const changed = fields.filter(({ name, type, byDefault }) => {
    const v = settings.values[name];
    return type !== "stream" && v !== undefined && v !== null && !same(v, byDefault);
  }).length;
  return (
    <details
      className="dw-sec dw-fine"
      open={open}
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        localStorage.setItem(OPEN, e.currentTarget.open ? "1" : "0");
      }}
    >
      <summary>
        <h4>
          {title}
          {changed > 0 && <span className="dw-fine-n">{t("det.fine.changed", { n: changed })}</span>}
        </h4>
      </summary>
      <p className="sub dw-fine-lead">{t("det.fine.lead")}</p>
      {fields.map((f) => (
        <Fine key={f.name} field={f} settings={settings} frame={frame} />
      ))}
    </details>
  );
}

interface FineProps {
  field: FineField;
  settings: Settings;
  frame: Frame | null;
}
function Fine({ field, settings, frame }: FineProps) {
  const t = useT();
  const { values, set, open, label } = settings;
  const { name, type, byDefault, min = 0, max = 0, step } = field;
  const value = values[name] ?? byDefault;
  const common = { label: label(name), help: HELP[name] && t(HELP[name]), disabled: !open(name) };
  switch (type) {
    case "number":
      return (
        <NumberRow
          {...common}
          unit={UNIT[name] ? t(UNIT[name]) : ""}
          min={min}
          max={max}
          step={step}
          value={typeof value === "number" ? value : undefined}
          onChange={(v) => set(name, v, byDefault)}
        />
      );
    case "switch":
      return <SwitchRow {...common} apart on={value === true} onChange={(v) => set(name, v, byDefault)} />;
    case "stream":
    case "select":
      return <Choice field={field} settings={settings} />;
    case "quad":
      return frame && <Calibration settings={settings} frame={frame} />;
    default:
      return <Pair field={field} settings={settings} />;
  }
}

function Choice({ field: { name, type, byDefault }, settings }: Omit<FineProps, "frame">) {
  const t = useT();
  const id = useId();
  const { values, set, open, label, streams } = settings;
  const options =
    type === "stream"
      ? streams.map((s) => [s.id, s.name] as const)
      : name === "frameWidth"
        ? [0, 1920, 1280, 640].map((n) => [n, n ? t("det.fine.widthTo", { n }) : t("det.fine.widthAny")] as const)
        : (["wall", "ceiling"] as const).map((p) => [p, t(`det.fine.${p}`)] as const);
  const value = values[name] ?? byDefault ?? options[0]?.[0];
  return (
    <div className="dw-f">
      <label htmlFor={id}>{label(name)}</label>
      <select
        id={id}
        disabled={!open(name)}
        value={typeof value === "number" || typeof value === "string" ? value : ""}
        onChange={(e) => set(name, options.find(([v]) => String(v) === e.target.value)?.[0], byDefault)}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      {HELP[name] && <Help>{t(HELP[name])}</Help>}
    </div>
  );
}

/** Пара чисел: диапазон, окно в точках. Уходит целиком; обе части пусты — поля нет. */
function Pair({ field: { name, type, min = 0, max = 500 }, settings }: Omit<FineProps, "frame">) {
  const t = useT();
  const { values, set, open, label } = settings;
  const { shown, change } = useHalf(
    readPair(type, values[name], max),
    (pair) => set(name, pair && writePair(type, ...pair, values[name])),
    ([a, b]) => type !== "range" || a <= b,
  );
  const limits = type === "range" ? { min, max } : { min: 1, max: 10_000 };
  const texts: readonly [MessageKey, MessageKey] =
    type === "range" ? ["det.size.min", "det.size.max"] : ["det.width", "det.height"];
  return (
    <div className="dw-f dw-num" role="group" aria-label={label(name)}>
      <label>{label(name)}</label>
      <span className="dw-in">
        {([0, 1] as const).map((i) => (
          <span key={i} style={{ display: "contents" }}>
            {i === 1 && <span>{type === "range" ? "–" : "×"}</span>}
            <NumberInput
              {...limits}
              empty={type !== "range"}
              label={t(texts[i])}
              disabled={!open(name)}
              value={shown[i]}
              onChange={(n) => change(i, n)}
            />
          </span>
        ))}
        <span>{t(type === "range" ? "det.speedUnit" : "det.pixels")}</span>
      </span>
      {HELP[name] && <Help>{t(HELP[name])}</Help>}
    </div>
  );
}
function readPair(type: FineField["type"], value: unknown, max: number): PairValue {
  if (type === "range") {
    const v = (value ?? {}) as { min?: number; max?: number };
    return [v.min ?? 0, v.max ?? max];
  }
  const v = (value ?? {}) as { width?: number; height?: number };
  return [v.width, v.height];
}
function writePair(type: FineField["type"], a: number, b: number, was: unknown) {
  if (type === "range") return { min: a, max: b };
  return { ...(was as object | undefined), width: a, height: b };
}

function Calibration({ settings, frame }: { settings: Settings; frame: Frame }) {
  const t = useT();
  const { values, set, label } = settings;
  const drawn = pointsOf(values["speedCalibArea"]).length > 0;
  return (
    <div className="dw-f">
      <label>{label("speedCalibArea")}</label>
      <div className="dw-row">
        <span className="sub">{t(drawn ? "det.fine.calibSet" : "det.fine.calibNone")}</span>
        {canDraw(settings) && (
          <>
            <DrawButton frame={frame} what="cal" label={t(drawn ? "det.fine.calibAgain" : "det.fine.calibDraw")} />
            {drawn && (
              <Button small onClick={() => set("speedCalibArea", undefined)}>
                <Icon name="trash" />
                {t("det.fine.calibRemove")}
              </Button>
            )}
          </>
        )}
      </div>
      <Help>{t("det.fine.speedCalib")}</Help>
    </div>
  );
}
