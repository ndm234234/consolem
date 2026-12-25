import { useId } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { isScenario } from "../model";
import { Card, NumberInput } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import { DAYS } from "../schedule/days";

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
/** Запуск по времени: дни, час, повтор. */
export function RunAtFields({ content: c, onChange }: Omit<Props, "error">) {
  const t = useT();
  const id = useId();
  const canRepeat = useReference()?.ruleFeatures?.includes("every") ?? false;
  const at = c.runAt;
  if (!at) return null;
  const set = (next: Partial<typeof at>) => onChange({ ...c, runAt: { ...at, ...next } });
  const setEvery = (everyMin: number | null) => {
    const { days, time, randomShift } = at;
    onChange({
      ...c,
      runAt: { days, time, ...(everyMin !== null && { everyMin, ...(randomShift && { randomShift }) }) },
    });
  };
  const repeats = at.everyMin !== undefined;
  return (
    <>
      <div className="rl-chips" role="group" aria-label={t("rules.start.days")}>
        {DAYS.map((d) => {
          const on = at.days.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              className={on ? "stchip on" : "stchip"}
              onClick={() => set({ days: on ? at.days.filter((x) => x !== d) : [...at.days, d].sort((a, b) => a - b) })}
            >
              <span className="stchip-lab">{t(`rules.dow.${d}`)}</span>
            </button>
          );
        })}
      </div>
      <div className="g" style={{ marginBlockStart: 8 }}>
        <div>
          <label htmlFor={id}>{t("rules.start.time")}</label>
          <input id={id} type="time" value={at.time} onChange={(e) => set({ time: e.target.value })} />
        </div>
      </div>
      {(canRepeat || repeats) && (
        <label className="rl-flag">
          <input type="checkbox" checked={repeats} onChange={() => setEvery(repeats ? null : 60)} />{" "}
          {t("rules.start.repeat")}
        </label>
      )}
      {at.everyMin !== undefined && (
        <div className="rl-foot">
          <span className="rl-win">
            {t("rules.start.each")}{" "}
            <NumberInput
              label={t("rules.param.minutes")}
              min={1}
              max={10080}
              clamp
              value={at.everyMin}
              onChange={(everyMin) => set({ everyMin })}
            />{" "}
            {t("rules.min")}
          </span>
          <label className="rl-flag">
            <input
              type="checkbox"
              checked={at.randomShift ?? false}
              onChange={() => set({ randomShift: !at.randomShift })}
            />{" "}
            {t("rules.start.random")}
          </label>
        </div>
      )}
      <p className="sub">{t(repeats ? "rules.start.everyHint" : "rules.start.hint")}</p>
    </>
  );
}
