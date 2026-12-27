import { useId, useState } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { INTERVAL_MAX, intervalSec, isAllDay, restartsDaily, withInterval } from "../../../form/rules/interval";
import { Button } from "../../../ui/Button";
import { isScenario } from "../model";
import { Card, Segment } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import { DAYS } from "../schedule/days";
import { useDays } from "../useDays";
import { DurationInput } from "./DurationInput";
import "./waits.css";

interface Props {
  content: RuleContent;
  error: string | undefined;
  onChange: (content: RuleContent) => void;
}
/** «Запуск»: по времени или вручную. */
export function RunAtCard({ content: c, error, onChange }: Props) {
  const t = useT();
  return (
    <Card title={t("rules.start")} error={error}>
      <Row at="start">
        {c.start === "manual" || !c.runAt ? (
          <p>{t(isScenario(c) ? "rules.start.workHint" : "rules.start.manualHint")}</p>
        ) : (
          <RunAtFields content={c} onChange={onChange} />
        )}
      </Row>
    </Card>
  );
}
type RunAt = NonNullable<RuleContent["runAt"]>;
const HOUR = 3600;
/** Сколько запусков с этим интервалом бывает за минуту. Случайный момент сближает два соседних: у длинного — почти никогда */
const perMinute = (sec: number, random: boolean) => Math.ceil(60 / sec) + (random && sec < 300 ? 1 : 0);

/** Запуск по времени: в заданное время выбранных дней или через интервал. */
export function RunAtFields({ content: c, onChange }: Omit<Props, "error">) {
  const t = useT();
  const features = useReference()?.ruleFeatures;
  // Выбор переключили и вернули — то, что набрали в каждом из двух, на месте
  const [left, setLeft] = useState<Partial<Record<"time" | "interval", RunAt>>>({});
  const at = c.runAt;
  if (!at) return null;
  const set = (runAt: RunAt) => onChange({ ...c, runAt });
  const sec = intervalSec(at);
  const now = sec === undefined ? "time" : "interval";
  const turn = (how: "time" | "interval") => {
    if (how === now) return;
    const fresh =
      how === "time" ? withInterval(at, null, true) : withInterval({ days: [...DAYS], time: "00:00" }, HOUR, true);
    setLeft({ ...left, [now]: at });
    set(left[how] ?? fresh);
  };
  return (
    <>
      {(features?.includes("every") || sec !== undefined) && (
        <Segment
          label={t("rules.start.how")}
          options={[
            { id: "time", label: t("rules.start.byTime") },
            { id: "interval", label: t("rules.start.byInterval") },
          ]}
          value={now}
          onChange={turn}
        />
      )}
      {sec === undefined ? (
        <>
          <DaysAndTime at={at} label={t("rules.start.time")} onChange={set} />
          <p className="sub">{t("rules.start.hint")}</p>
        </>
      ) : (
        <IntervalFields content={c} at={at} sec={sec} onChange={onChange} />
      )}
    </>
  );
}

interface DaysProps {
  at: RunAt;
  label: string;
  onChange: (at: RunAt) => void;
}
function DaysAndTime({ at, label, onChange }: DaysProps) {
  const t = useT();
  const id = useId();
  const turn = (d: number) =>
    at.days.includes(d) ? at.days.filter((x) => x !== d) : [...at.days, d].sort((a, b) => a - b);
  return (
    <div className="wt-line">
      <div className="rl-chips" role="group" aria-label={t("rules.start.days")}>
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={at.days.includes(d)}
            className={at.days.includes(d) ? "stchip on" : "stchip"}
            onClick={() => onChange({ ...at, days: turn(d) })}
          >
            <span className="stchip-lab">{t(`rules.dow.${d}`)}</span>
          </button>
        ))}
      </div>
      <span className="wt-time">
        <label htmlFor={id}>{label}</label>
        <input id={id} type="time" value={at.time} onChange={(e) => onChange({ ...at, time: e.target.value })} />
      </span>
    </div>
  );
}

interface IntervalProps extends Omit<Props, "error"> {
  at: RunAt;
  sec: number;
}
/** «Через интервал»: сам интервал. Дни и начало нужны редко — они свёрнуты в одну строку. */
function IntervalFields({ content: c, at, sec, onChange }: IntervalProps) {
  const t = useT();
  const days = useDays();
  const inSeconds = useReference()?.ruleFeatures?.includes("everySec") ?? false;
  const [opened, setOpened] = useState(false);
  const set = (runAt: RunAt) => onChange({ ...c, runAt });
  const random = at.randomShift === true;
  // Дней нет — правило не запустится: поля видны, пока их не заполнят
  const unset = !at.days.length || !at.time;
  const open = opened || unset;
  const need = sec > 0 ? perMinute(sec, random) : 0;
  return (
    <>
      <div className="wt-line">
        <DurationInput
          shown
          label={t("rules.start.interval")}
          min={inSeconds ? 1 : 60}
          max={INTERVAL_MAX}
          value={sec}
          onChange={(next) => set(withInterval(at, next, inSeconds))}
        />
        <label className="rl-flag">
          <input type="checkbox" checked={random} onChange={() => set({ ...at, randomShift: !random })} />{" "}
          {t("rules.start.random")}
        </label>
      </div>
      {need > c.ratePerMinute && (
        <div className="wt-line" role="status">
          <span className="wt-warn">{t("rules.start.rate", { n: c.ratePerMinute })}</span>
          <Button small onClick={() => onChange({ ...c, ratePerMinute: need })}>
            {t("rules.start.rateUp", { n: need })}
          </Button>
        </div>
      )}
      <div className="wt-line">
        <span>
          {isAllDay(at)
            ? t("rules.start.always")
            : t("rules.start.from", { days: days(at.days), time: at.time || "—" })}
        </span>
        {!unset && (
          <Button small aria-expanded={open} onClick={() => setOpened(!open)}>
            {t(open ? "rules.start.less" : "rules.start.edit")}
          </Button>
        )}
      </div>
      {open && <DaysAndTime at={at} label={t("rules.start.begin")} onChange={set} />}
      <p className="sub">{t(restartsDaily(at) ? "rules.start.daily" : "rules.start.long", { time: at.time || "—" })}</p>
    </>
  );
}
