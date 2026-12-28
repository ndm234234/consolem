import type { ReactNode } from "react";
import type { RuleAfter, RuleRunWork, RuleStep, RuleWaitEvent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { allSteps, DEPTH_MAX, depthOfStep, nestedCount, type ControlStep } from "../model";
import { isNoLimit, WAIT_MAX, withNoLimit } from "../waits";
import { useReference } from "../queries";
import { CallFields } from "../work/CallFields";
import { useTasks } from "../work/tasks";
import { CheckFields } from "./CheckFields";
import type { StepContext } from "./context";
import { DurationInput } from "./DurationInput";
import { EscalateFields } from "./EscalateFields";
import { RoleSelect } from "./RoleSelect";
import { TemplateField } from "./TemplateField";
import { useDropQuestion } from "./useDropQuestion";
import { WaitEvents } from "./WaitEvents";

/** Параметры задания в обычном правиле. Исходов у него нет: правило задание не ждёт. */
function TaskFields({
  step,
  isEventRule,
  onChange,
}: {
  step: RuleRunWork;
  isEventRule: boolean;
  onChange: (step: RuleStep) => void;
}) {
  const t = useT();
  const task = useTasks()?.get(step.kind);
  return task ? (
    <CallFields
      key={step.kind}
      alone
      step={step}
      task={task}
      eventHint={isEventRule ? t("agt.work.eventAutoParam") : undefined}
      onChange={onChange}
    />
  ) : null;
}

interface LimitProps<T> {
  step: T;
  onChange: (step: T) => void;
}
/** Сколько ждать: «не дольше ЧЧ:ММ:СС» или без ограничения — одной строкой под выбором шага. */
function WaitLimit<T extends RuleWaitEvent | RuleAfter>({
  step,
  children,
  onChange,
}: LimitProps<T> & { children?: ReactNode }) {
  const t = useT();
  const { ask, question } = useDropQuestion();
  const free = isNoLimit(step);
  const canFree = (useReference()?.ruleFeatures?.includes("waitNoLimit") ?? false) || free;
  return (
    <div className="wt-line wt-limit">
      <DurationInput
        shown
        label={t("rules.notLonger")}
        min={1}
        max={WAIT_MAX}
        disabled={free}
        value={step.sec}
        onChange={(sec) => onChange({ ...step, sec })}
      />
      {canFree && (
        <label className="rl-flag">
          <input
            type="checkbox"
            checked={free}
            onChange={() => {
              const set = () => onChange(withNoLimit(step, !free));
              ask("dropLate", free ? 0 : allSteps(step.no ?? []).length, set);
            }}
          />{" "}
          {t("rules.noLimit")}
        </label>
      )}
      {children}
      {question}
    </div>
  );
}
/** «Дождаться конца предыдущего шага». Ветки — по желанию: у шага, который создала прежняя система, их нет. */
function AfterFields({ step, content, onChange }: Pick<StepContext, "content"> & LimitProps<RuleAfter>) {
  const t = useT();
  const { ask, question } = useDropQuestion();
  const reference = useReference();
  const forked = "yes" in step || "no" in step;
  const depth = depthOfStep(content.steps, step) ?? 0;
  const canFork =
    reference?.ruleFeatures?.includes("afterBranches") === true && depth < (reference.limits.ruleDepth ?? DEPTH_MAX);
  const turn = () => {
    const { control, sec, noLimit } = step;
    const bare: RuleAfter = { control, sec, ...(noLimit && { noLimit }) };
    if (forked) ask("dropBranches", nestedCount(step), () => onChange(bare));
    else onChange({ ...bare, yes: [], no: [] });
  };
  return (
    <WaitLimit step={step} onChange={onChange}>
      {(canFork || forked) && (
        <label className="rl-flag">
          <input type="checkbox" checked={forked} onChange={turn} /> {t("rules.after.fork")}
        </label>
      )}
      {question}
    </WaitLimit>
  );
}
/** «Ждать событие»: события, срок. Событий нет — ждут только время: для этого есть свой шаг, а почему, говорит ошибка. */
function WaitEventFields(props: Pick<StepContext, "words"> & LimitProps<RuleWaitEvent> & { onWait: () => void }) {
  const { step, words, onChange, onWait } = props;
  const t = useT();
  return (
    <>
      <WaitEvents step={step} words={words} onChange={onChange} />
      {step.event.event === "" && (
        <div className="wt-line wt-add">
          <Button small onClick={onWait}>
            {t("rules.wait.instead")}
          </Button>
        </div>
      )}
      <WaitLimit step={step} onChange={onChange} />
    </>
  );
}

type Props = StepContext & { step: ControlStep; onChange: (step: RuleStep) => void };

/** Поля шага хода выполнения: ждать, спросить, проверить… */
export function ControlFields({ step, onChange, ...ctx }: Props) {
  const t = useT();
  const { ask, question } = useDropQuestion();
  switch (step.control) {
    case "wait":
      return (
        <DurationInput
          label={t("rules.wait.time")}
          min={1}
          max={WAIT_MAX}
          value={step.sec}
          onChange={(sec) => onChange({ ...step, sec })}
        />
      );
    case "after":
      return <AfterFields step={step} content={ctx.content} onChange={onChange} />;
    case "waitEvent":
      return (
        <>
          <WaitEventFields
            step={step}
            words={ctx.words}
            onChange={onChange}
            onWait={() => {
              const { sec } = step;
              ask("dropBranches", nestedCount(step), () => onChange({ control: "wait", sec }));
            }}
          />
          {question}
        </>
      );
    case "ask":
      return (
        <>
          <TemplateField
            label={t("rules.ask.text")}
            value={step.text}
            example={ctx.example}
            checks={ctx.checks}
            content={ctx.content}
            words={ctx.words}
            onChange={(text) => onChange({ ...step, text })}
          />
          <RoleSelect
            label={t("rules.role")}
            value={step.roleId}
            onChange={(roleId) => onChange({ ...step, roleId })}
          />
          <DurationInput
            shown
            label={t("rules.ask.wait")}
            min={1}
            max={WAIT_MAX}
            value={step.sec}
            onChange={(sec) => onChange({ ...step, sec })}
          />
          <div className="rl-f rl-dflt">
            {t("rules.ask.else")}{" "}
            <select
              aria-label={t("rules.ask.default")}
              value={step.default}
              onChange={(e) => onChange({ ...step, default: e.target.value === "yes" ? "yes" : "no" })}
            >
              <option value="yes">{t("rules.ask.yes")}</option>
              <option value="no">{t("rules.ask.no")}</option>
            </select>
          </div>
        </>
      );
    case "escalate":
      return <EscalateFields step={step} onChange={onChange} />;
    case "check":
      return <CheckFields step={step} onChange={onChange} {...ctx} />;
    case "runWork":
      return <TaskFields step={step} isEventRule={ctx.content.start === "event"} onChange={onChange} />;
    case "abort":
      return null;
  }
}
