import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { Settings } from "./family";
import {
  GAUGE_NUMBERS,
  gaugeOf,
  hasHuman,
  humanOf,
  levelOf,
  lineAt,
  NEW_GAUGE,
  NEW_HUMAN,
  NEW_PEOPLE,
  peopleOf,
  type Gauge,
} from "./marks";
import { Help, NumberInput, NumberRow, Section } from "./rows";
import { percent } from "./size";
import { useHalf } from "./useHalf";
import type { Marks } from "./useMarks";

interface Props {
  settings: Settings;
  marks: Marks;
}
interface ToggleProps {
  on: boolean;
  locked: boolean;
  onSet: () => void;
  onRemove: () => void;
}
/** «Задать на кадре» или «Убрать с кадра». */
function Toggle({ on, locked, onSet, onRemove }: ToggleProps) {
  const t = useT();
  if (locked) return null;
  return (
    <div className="dw-row">
      <Button small onClick={on ? onRemove : onSet}>
        <Icon name={on ? "trash" : "plus"} />
        {t(on ? "det.mark.remove" : "det.mark.set")}
      </Button>
    </div>
  );
}
function Warnings({ texts }: { texts: readonly (string | false)[] }) {
  const shown = texts.filter((x) => x !== false);
  return shown.map((text) => (
    <div key={text} className="nt part" role="status">
      {text}
    </div>
  ));
}

/** Размер человека у детектора толпы. */
export function HumanSection({ settings, marks }: Props) {
  const t = useT();
  const { values, set, open, label } = settings;
  const locked = !open("humanSize");
  const size = humanOf(values);
  const { shown, change } = useHalf(
    size ? [percent(size[0]), percent(size[1])] : [undefined, undefined],
    (pair) =>
      set(
        "humanSize",
        pair?.map((v) => v / 100),
      ),
    () => true,
  );
  if (!hasHuman(settings)) return null;
  const input = (i: 0 | 1) => (
    <NumberInput
      empty
      label={t(i ? "det.height" : "det.width")}
      min={0.5}
      max={100}
      step={0.5}
      disabled={locked}
      value={shown[i]}
      onChange={(n) => change(i, n)}
    />
  );
  return (
    <Section title={label("humanSize")}>
      <div className="dw-f">
        <div className="dw-sz-r">
          <span>{t("det.human.size")}</span>
          <span className="dw-in">
            {input(0)}
            <span>×</span>
            {input(1)}
            <span>{t("det.ofFrame")}</span>
          </span>
        </div>
        <Help>{t(size ? "det.human.help" : "det.human.none")}</Help>
        <Toggle
          on={size !== null}
          locked={locked}
          onSet={() => {
            set("humanSize", NEW_HUMAN);
            marks.added("human");
          }}
          onRemove={() => {
            set("humanSize", undefined);
            marks.select(null);
          }}
        />
      </div>
    </Section>
  );
}

/** Область и сектора счётчика людей. */
export function PeopleSection({ settings: { values, set, open }, marks }: Props) {
  const locked = !open("peopleZone");
  const t = useT();
  const zone = peopleOf(values);
  const toggle = (
    <Toggle
      on={zone !== null}
      locked={locked}
      onSet={() => {
        set("peopleZone", NEW_PEOPLE);
        marks.added("people");
      }}
      onRemove={() => {
        set("peopleZone", undefined);
        marks.select(null);
      }}
    />
  );
  if (!zone)
    return (
      <Section title={t("det.people.title")}>
        <p className="sub">{t("det.people.none")}</p>
        {toggle}
      </Section>
    );
  const { rect, entryDeg } = zone;
  const [a, b] = entryDeg;
  const flat = rect[0][0] === rect[1][0] || rect[0][1] === rect[1][1];
  const ray = (i: 0 | 1) => (
    <span className="dw-in">
      <NumberInput
        label={t("det.people.ray", { n: i + 1 })}
        min={0}
        max={359}
        disabled={locked}
        value={entryDeg[i]}
        onChange={(n) => {
          if (n !== undefined) set("peopleZone", { ...zone, entryDeg: i ? [a, n] : [n, b] });
        }}
      />
      <span>°</span>
    </span>
  );
  return (
    <Section title={t("det.people.title")}>
      <div className="dw-f">
        <div className="dw-sz-r">
          <span className="dw-pc-k in">{t("det.people.in")}</span>
          <span className="dw-in-g">
            {ray(0)} – {ray(1)}
          </span>
        </div>
        <div className="dw-sz-r">
          <span className="dw-pc-k out">{t("det.people.out")}</span>
          <span className="sub">{`${b}° – ${a}°`}</span>
        </div>
        <div>
          <Warnings texts={[a === b && t("det.people.sameRays"), flat && t("det.people.flat")]} />
        </div>
        <Help>{t("det.people.help")}</Help>
      </div>
      {toggle}
    </Section>
  );
}

const LINES = ["eventLine", "warningLine"] as const;
/** Шкала и линии уровня воды. */
export function WaterSection({ settings: { values, set, open }, marks }: Props) {
  const locked = !open("waterGauge");
  const t = useT();
  const gauge = gaugeOf(values);
  const toggle = (
    <Toggle
      on={gauge !== null}
      locked={locked}
      onSet={() => {
        set("waterGauge", NEW_GAUGE);
        marks.added("water:scale");
      }}
      onRemove={() => {
        set("waterGauge", undefined);
        marks.select(null);
      }}
    />
  );
  if (!gauge)
    return (
      <Section title={t("det.water")}>
        <p className="sub">{t("det.water.none")}</p>
        {toggle}
      </Section>
    );
  const { min, max, visibleMin, visibleMax } = gauge;
  const put = (next: Partial<Gauge>) => set("waterGauge", { ...gauge, ...next });
  return (
    <Section title={t("det.water")}>
      <div className="dw-f">
        {LINES.map((part) => (
          <div key={part} className="dw-wl-k">
            <span className={part === "eventLine" ? "dw-wl-sw ev" : "dw-wl-sw warn"} />
            {t(`det.water.about.${part}`)}
          </div>
        ))}
        <Help>{t("det.water.help")}</Help>
      </div>
      {LINES.map((part) => (
        <NumberRow
          key={part}
          label={t(`det.water.level.${part}`)}
          min={Math.min(min, max)}
          max={Math.max(min, max)}
          step="any"
          disabled={locked}
          value={levelOf(gauge, gauge[part]) ?? undefined}
          onChange={(n) => {
            if (n !== undefined) put({ [part]: lineAt(gauge, gauge[part], n) });
          }}
        />
      ))}
      {GAUGE_NUMBERS.map((name) => (
        <NumberRow
          key={name}
          strict
          label={t(`det.water.n.${name}`)}
          min={name === "step" ? 0.001 : -1000}
          max={1000}
          step="any"
          disabled={locked}
          value={gauge[name]}
          onChange={(n) => {
            if (n !== undefined) put({ [name]: n });
          }}
        />
      ))}
      <div>
        <Warnings
          texts={[min >= max && t("det.water.badRange"), visibleMin > visibleMax && t("det.water.badVisible")]}
        />
      </div>
      <Help>{t("det.water.numbersHelp")}</Help>
      {toggle}
    </Section>
  );
}
