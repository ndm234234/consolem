import { useId, useState } from "react";
import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { minutes } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { buildAiModelOptions, formatAiModelLabel, useAiAccounts } from "../agt/api";
import type { AiAccount } from "../agt/types";
import { without } from "../model";
import { applyAiModelSelection, asExtendedRunWork, type ExtendedRunWork, type PriorStepOption } from "./flow";
import { isWideParam, ParamFields } from "./ParamFields";
import { lackOf, staleOf, wrongOf, type Task } from "./tasks";
import "../agt/agt.css";

interface Props {
  step: RuleRunWork;
  task: Task;
  /** Обычное правило задание не ждёт: срок — у самой работы */
  alone?: boolean;
  /** Подсказка про автоматический параметр event в правилах по событию */
  eventHint?: string | undefined;
  /** Более ранние шаги runWork сценария для выбора resumeFromStep */
  priorSteps?: readonly PriorStepOption[];
  /** Уже загруженные учётки ИИ (если переданы родителем, отдельный запрос не нужен) */
  aiAccounts?: readonly AiAccount[];
  /** Атомарное обновление resumeFromStep + материализация stepId на выбранном раннем шаге */
  onSelectResume?: (stepId: string) => void;
  /** Для тестов и предпросмотра: сразу раскрыть панель параметров */
  defaultOpen?: boolean;
  onChange: (step: RuleRunWork) => void;
}
/** С чем запустить задание: ссылка в строке, поля под ней. Строка остаётся короткой. */
export function CallFields({
  step,
  task,
  alone = false,
  eventHint,
  priorSteps = [],
  aiAccounts,
  onSelectResume,
  defaultOpen,
  onChange,
}: Props) {
  const t = useT();
  const baseId = useId();
  const { params = {} } = step;
  const ext = asExtendedRunWork(step);
  const { accounts: fetchedAccounts } = useAiAccounts(!alone && aiAccounts === undefined);
  const accounts = aiAccounts ?? fetchedAccounts;
  const modelOptions = buildAiModelOptions(accounts);
  const [open, setOpen] = useState<boolean | null>(defaultOpen ?? null);
  const stale = staleOf(task, params);
  // Чего-то не хватает — поля видны сразу
  const shown = open ?? (stale.length > 0 || lackOf(task, params).length > 0 || wrongOf(task, params) !== undefined);
  const hasTimeoutParam = task.fields.some(([name]) => name === "timeout_sec");
  const showAiModel = !alone;
  const showResume = !alone && (priorSteps.length > 0 || Boolean(ext.resumeFromStep));
  const extraCount = (hasTimeoutParam ? 0 : 1) + (showAiModel ? 1 : 0) + (showResume ? 1 : 0);
  const compactCount = task.fields.filter(([name, schema]) => !isWideParam(name, schema)).length + extraCount;
  const n =
    Object.keys(params).length +
    (!hasTimeoutParam && step.timeoutSec ? 1 : 0) +
    (showAiModel && ext.aiModel ? 1 : 0) +
    (showResume && ext.resumeFromStep ? 1 : 0);
  const total = task.fields.length + extraCount;
  const label =
    n > 0
      ? t("agt.work.paramsCount", { n, total })
      : total > 0
        ? t("agt.work.paramsTotal", { total })
        : t("rules.work.params", { n });
  const change = (next: RuleRunWork) => {
    setOpen(true);
    onChange(next);
  };
  const set = (values: Record<string, unknown>) => {
    const { params: was, ...rest } = step;
    if (Object.keys(values).length) change({ ...rest, params: values });
    else if (was) change(rest);
  };
  const aiModelValue = ext.aiModel ?? "";
  const resumeValue = ext.resumeFromStep ?? "";
  const hasUnknownModel = Boolean(aiModelValue) && !modelOptions.some((o) => o.value === aiModelValue);
  const hasUnknownResume = Boolean(resumeValue) && !priorSteps.some((p) => p.stepId === resumeValue);
  const handleResumeChange = (nextStepId: string) => {
    setOpen(true);
    if (onSelectResume) {
      onSelectResume(nextStepId);
      return;
    }
    const trimmed = nextStepId.trim();
    const next: ExtendedRunWork = { ...ext };
    if (!trimmed) {
      delete next.resumeFromStep;
    } else {
      delete next.aiModel;
      next.resumeFromStep = trimmed;
    }
    onChange(next);
  };

  return (
    <>
      <button type="button" className="lk lk-act" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        {label}
      </button>
      {eventHint && <span className="agt-event-param-hint">{eventHint}</span>}
      {shown && (
        <div className="wk-call">
          {stale.map((field) => (
            <p key={field} className="sub">
              {t("rules.work.stale", { field, value: JSON.stringify(params[field]) })}{" "}
              <button type="button" className="lk lk-act" onClick={() => set(without(params, field))}>
                {t("rules.work.dropValue")}
              </button>
            </p>
          ))}
          <div className="g agt-call-grid" data-compact={compactCount}>
            <ParamFields
              task={task}
              params={params}
              onChange={set}
              afterCompact={
                <>
                  {!hasTimeoutParam && (
                    <MinutesField
                      label={t(alone ? "rules.work.limit" : "rules.work.wait")}
                      value={step.timeoutSec ?? null}
                      // Пусто — срок самого задания
                      placeholder={
                        task.timeoutSec === null
                          ? t("work.limitNone")
                          : t("rules.work.waitOwn", { n: minutes(task.timeoutSec) })
                      }
                      onChange={(timeoutSec) => {
                        const { timeoutSec: was, ...rest } = step;
                        if (timeoutSec !== null) change({ ...rest, timeoutSec });
                        else if (was !== undefined) change(rest);
                      }}
                    />
                  )}
                  {showAiModel && (
                    <div className="agt-step-field">
                      <label htmlFor={`${baseId}-ai-model`}>{t("agt.work.aiModel")}</label>
                      <select
                        id={`${baseId}-ai-model`}
                        aria-label={t("agt.work.aiModel")}
                        value={aiModelValue}
                        disabled={Boolean(resumeValue)}
                        onChange={(e) => change(applyAiModelSelection(step, e.target.value))}
                      >
                        <option value="">{t("agt.work.aiModelDefault")}</option>
                        {hasUnknownModel && (
                          <option value={aiModelValue}>{formatAiModelLabel(aiModelValue, accounts)}</option>
                        )}
                        {modelOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {resumeValue && <p className="agt-step-field-hint">{t("agt.work.aiModelFromResumed")}</p>}
                    </div>
                  )}
                  {showResume && (
                    <div className="agt-step-field">
                      <label htmlFor={`${baseId}-resume`}>{t("agt.work.resumeFromStep")}</label>
                      <select
                        id={`${baseId}-resume`}
                        aria-label={t("agt.work.resumeFromStep")}
                        value={resumeValue}
                        onChange={(e) => handleResumeChange(e.target.value)}
                      >
                        <option value="">{t("agt.work.resumeNewSession")}</option>
                        {hasUnknownResume && <option value={resumeValue}>{resumeValue}</option>}
                        {priorSteps.map((p) => (
                          <option key={p.stepId} value={p.stepId}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              }
            />
          </div>
        </div>
      )}
    </>
  );
}
