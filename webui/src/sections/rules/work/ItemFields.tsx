import { useState } from "react";
import type { RuleLoop, RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { NumberInput } from "../parts";
import { CallFields } from "./CallFields";
import { isEndless, isTask, ROUNDS_MAX, type Outcome } from "./flow";
import { OutcomeSelect, outcomesOf } from "./OutcomeSelect";
import type { Task } from "./tasks";
import "./flow.css";

interface Props {
  num: string;
  step: RuleRunWork | RuleLoop;
  /** Нет его — задания ещё не прочитаны или такого больше нет */
  task: Task | undefined;
  inLoop: boolean;
  canNest: boolean;
  onChange: (step: RuleRunWork | RuleLoop) => void;
}
/** Поля задания или повтора в окне схемы. Вложенные пункты добавляют на самой схеме. */
export function ItemFields({ num, step, task, inLoop, canNest, onChange }: Props) {
  const t = useT();
  // Исходы, где переход выбрали пунктом своего списка, а не самим исходом
  const [own, setOwn] = useState<readonly Outcome[]>([]);
  if (isTask(step))
    return (
      <>
        <div className="rl-row st-dlg-f">
          {task && <CallFields key={step.kind} step={step} task={task} onChange={onChange} />}
        </div>
        <div className="wk-outs st-dlg-outs" role="group" aria-label={t("rules.stepDlg.outcomes")}>
          <div className="rl-th">{t("rules.stepDlg.outcomes")}</div>
          {outcomesOf(step, task?.outcomes).map(({ outcome: o, absent, steps, put }) => (
            <OutcomeSelect
              key={o}
              badge={<span className={`wk-badge ${o}`}>{t(`rules.outcome.${o}`)}</span>}
              label={t("rules.work.outcomeN", { n: num, outcome: t(`rules.outcome.${o}`) })}
              absent={absent}
              steps={steps}
              own={own.includes(o)}
              inLoop={inLoop}
              canNest={canNest}
              onChange={(list, isOwn) => {
                setOwn(isOwn ? [...own, o] : own.filter((x) => x !== o));
                onChange(put(list));
              }}
            />
          ))}
          <p className="sub">{t("rules.stepDlg.outcomesHint")}</p>
        </div>
      </>
    );
  const { onExhausted, ...loop } = step;
  return (
    <>
      <div className="wk-loop">
        <Icon name="refresh-cw" /> {t("rules.work.roundsBefore")}{" "}
        <NumberInput
          label={t("rules.work.rounds")}
          min={1}
          max={ROUNDS_MAX}
          value={step.maxRounds}
          onChange={(maxRounds) => onChange({ ...step, maxRounds })}
        />{" "}
        {t("rules.work.roundsAfter", { n: step.maxRounds })}
      </div>
      <div className="wk-outs st-dlg-outs">
        <OutcomeSelect
          badge={<span className="wk-badge">{t("rules.work.exhausted")}</span>}
          label={t("rules.work.exhaustedN", { n: num })}
          absent="fail"
          steps={onExhausted}
          // После раундов повтора уже нет
          inLoop={false}
          canNest={canNest}
          onChange={(list) => onChange(list ? { ...loop, onExhausted: list } : loop)}
        />
        <p className="sub">{t("rules.stepDlg.loopHint")}</p>
        {isEndless(step) && (
          <div className="nt bk-warn" role="note">
            <Icon name="triangle-alert" /> {t("rules.work.endless")} {t("rules.flow.endlessFix")}
          </div>
        )}
      </div>
    </>
  );
}
