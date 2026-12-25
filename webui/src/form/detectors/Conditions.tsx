import { useT } from "../../core/i18n/I18n";
import type { Settings } from "./family";
import type { Point } from "../frame/geometry";
import { wayOf } from "./direction";
import { polylineOf } from "./zones";
import { Help, NumberRow, RangeRow, Section, SegRow, SwitchRow } from "./rows";

const num = (v: unknown, byDefault: number) => (typeof v === "number" ? v : byDefault);
/** У движения и трекера чувствительность — ползунок; шаблон камеры без чувствительности её не имеет. */
export const hasSensitivity = ({ family, option, has }: Settings) =>
  (family === "motion" || family === "tracker") && has("sensitivity") && !(option && option.sensitivityMin === null);

/** Условия срабатывания. */
export function Conditions({ settings }: { settings: Settings }) {
  const t = useT();
  const { family, values, has, set, open, option, label } = settings;
  const rows = [];
  const number = (
    name: string,
    text: string,
    min: number,
    max: number,
    byDefault: number,
    unit: string,
    help?: string,
  ) =>
    has(name) && (
      <NumberRow
        key={name}
        label={text}
        unit={unit}
        help={help}
        min={min}
        max={max}
        step={name === "analysisFps" ? 0.1 : 1}
        disabled={!open(name)}
        value={num(values[name], byDefault)}
        onChange={(v) => set(name, v, byDefault)}
      />
    );
  if (hasSensitivity(settings)) {
    const auto = family === "tracker" && has("autoSensitivity") && values["autoSensitivity"] === true;
    const min = option?.sensitivityMin ?? 1;
    const max = option?.sensitivityMax ?? 100;
    rows.push(
      auto ? (
        <div className="dw-f" key="auto">
          <label>{label("sensitivity")}</label>
          <p className="sub">{t("det.sens.auto")}</p>
        </div>
      ) : (
        <RangeRow
          key="sens"
          label={label("sensitivity")}
          help={t("det.sens.help")}
          min={min}
          max={max}
          disabled={!open("sensitivity")}
          value={num(values["sensitivity"], Math.floor((min + max) / 2))}
          onChange={(v) => set("sensitivity", v)}
        />
      ),
    );
  }
  if ((family === "neural" || family === "lpr") && has("confidence"))
    rows.push(
      <RangeRow
        key="confidence"
        label={t("det.confidence")}
        help={t("det.confidence.help")}
        unit=" %"
        min={10}
        max={99}
        disabled={!open("confidence")}
        value={num(values["confidence"], 60)}
        onChange={(v) => set("confidence", v, 60)}
      />,
    );
  if (family === "lpr" && has("plateWidth")) rows.push(<PlateWidth key="plate" settings={settings} />);
  if (family === "linecross" && has("direction"))
    rows.push(
      <Direction
        key="dir"
        value={values["direction"]}
        line={polylineOf(values["zone"])}
        disabled={!open("direction")}
        onChange={(v) => set("direction", v, "both")}
      />,
    );
  if (family === "motion")
    rows.push(number("minDurationSec", t("det.minDuration"), 0, 30, 0, t("det.sec"), t("det.minDuration.help")));
  if (family === "crowd") {
    rows.push(number("crowdMin", t("det.crowdMin"), 2, 50, 4, t("det.people")));
    rows.push(number("crowdHoldSec", t("det.crowdHold"), 1, 600, 10, t("det.sec"), t("det.crowdHold.help")));
  }
  if (family === "abandoned") rows.push(number("stillSec", t("det.still"), 5, 1800, 60, t("det.sec")));
  // Остановившийся объект (профиль 1.20): поля только у этого вида семейства other, схема других видов их не прячет
  if (family === "other" && values["analyticsKind"] === "stoppedObject") {
    rows.push(number("stopTimeSec", label("stopTimeSec"), 1, 60, 5, t("det.sec"), t("det.stopTime.help")));
    rows.push(number("stopWaitSec", label("stopWaitSec"), 1, 60, 3, t("det.sec"), t("det.stopWait.help")));
  }
  if (family === "neural")
    rows.push(number("analysisFps", label("analysisFps"), 0.1, 100, 6, t("det.fps"), t("det.neuralFps.help")));
  const shown = rows.filter(Boolean);
  return shown.length > 0 && <Section title={t("det.conditions")}>{shown}</Section>;
}

interface DirectionProps {
  help?: string;
  /** Линия A–B на кадре: у «A → B» и «B → A» первыми идут слова, куда идёт объект */
  line?: readonly Point[] | null;
  value: unknown;
  disabled: boolean;
  onChange: (value: string) => void;
}
export function Direction({ value, help, line, disabled, onChange }: DirectionProps) {
  const t = useT();
  const words = (v: "ab" | "ba", dir: string) => {
    const way = wayOf(line, v);
    return way ? t(`det.dir.${way}`, { dir }) : dir;
  };
  return (
    <SegRow
      label={t("det.direction")}
      help={help ?? t("det.direction.help")}
      disabled={disabled}
      value={value === "ab" || value === "ba" ? value : "both"}
      options={[
        ["ab", words("ab", "A → B")],
        ["ba", words("ba", "B → A")],
        ["both", t("det.direction.both")],
      ]}
      onChange={onChange}
    />
  );
}

function PlateWidth({ settings: { values, set, open, label } }: { settings: Settings }) {
  const t = useT();
  const { min = 0, max = 1 } = (values["plateWidth"] ?? {}) as { min?: number; max?: number };
  const input = (part: "min" | "max", value: number) => (
    <input
      type="range"
      min={0}
      max={100}
      step={0.5}
      aria-label={t(`det.size.${part}`)}
      value={value * 100}
      disabled={!open("plateWidth")}
      onChange={(e) => {
        const n = Number(e.target.value) / 100;
        // Обе части: правка заменяет поле целиком
        set("plateWidth", part === "min" ? { min: n, max: Math.max(n, max) } : { min: Math.min(n, min), max: n });
      }}
    />
  );
  const free = min === 0 && max === 1;
  return (
    <div className="dw-f">
      <label>
        {label("plateWidth")} <b>{free ? t("det.noLimit") : `${(min * 100).toFixed(1)}–${(max * 100).toFixed(1)}%`}</b>
      </label>
      <div className="dw-2r">
        {input("min", min)}
        {input("max", max)}
      </div>
      <Help>{t("det.plateWidth.help")}</Help>
    </div>
  );
}

/** Счёт людей в помещении (счётчик посетителей). */
export function IndoorCount({ settings: { values, has, set, open, label } }: { settings: Settings }) {
  const t = useT();
  if (!has("indoorCount")) return null;
  const on = values["indoorCount"] === true;
  return (
    <Section title={t("det.indoor")}>
      <SwitchRow
        label={label("indoorCount")}
        help={t("det.indoor.help")}
        on={on}
        disabled={!open("indoorCount")}
        onChange={(v) => set("indoorCount", v, false)}
      />
      {on &&
        (["indoorMax", "indoorStart"] as const).filter(has).map((name) => {
          const byDefault = name === "indoorMax" ? 10_000 : 0;
          return (
            <NumberRow
              key={name}
              label={label(name)}
              help={t(`det.${name}.help`)}
              unit={t("det.people")}
              min={0}
              max={100_000}
              disabled={!open(name)}
              value={num(values[name], byDefault)}
              onChange={(v) => set(name, v, byDefault)}
            />
          );
        })}
    </Section>
  );
}
