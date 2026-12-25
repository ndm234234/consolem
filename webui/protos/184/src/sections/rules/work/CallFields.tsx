import { useEffect, useRef, useState } from "react";
import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { minutes } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { without } from "../model";
import { externalLinkTarget } from "./flow";
import {
  isAiModelParam,
  isAiModelsParam,
  isGitRepoParam,
  isGitReposParam,
  isWideParam,
  ParamFields,
} from "./ParamFields";
import { lackOf, staleOf, wrongOf, type Task } from "./tasks";
import "../agt/agt.css";

interface Props {
  step: RuleRunWork;
  task: Task;
  /** Обычное правило задание не ждёт: срок — у самой работы */
  alone?: boolean;
  /** Подсказка про автоматический параметр event в правилах по событию */
  eventHint?: string | undefined;
  /** Для тестов и предпросмотра: сразу раскрыть панель параметров */
  defaultOpen?: boolean;
  onChange: (step: RuleRunWork) => void;
}

/** Параметры модели ИИ и Git-рабочей копии наследуются из продолжаемой CLI-сессии. */
function isInheritedOnResume(name: string, schema: FieldSchema): boolean {
  return (
    isAiModelParam(name, schema) ||
    isAiModelsParam(name, schema) ||
    isGitRepoParam(name, schema) ||
    isGitReposParam(name, schema)
  );
}

/** С чем запустить задание: ссылка в строке, поля под ней. Строка остаётся короткой. */
export function CallFields({ step, task, alone = false, eventHint, defaultOpen, onChange }: Props) {
  const t = useT();
  const { params = {} } = step;
  const isLinkedSession = Boolean(externalLinkTarget(step));
  const visibleFields = isLinkedSession
    ? task.fields.filter(([name, schema]) => !isInheritedOnResume(name, schema))
    : task.fields;
  const visibleNames = new Set(visibleFields.map(([name]) => name));
  const effectiveTask: Task = isLinkedSession
    ? {
        ...task,
        fields: visibleFields,
        all: task.all.filter(([name, schema]) => !isInheritedOnResume(name, schema)),
        required: task.required.filter((name) => visibleNames.has(name)),
      }
    : task;
  const [open, setOpen] = useState<boolean | null>(defaultOpen ?? null);
  const stale = staleOf(task, params);
  // Чего-то не хватает — поля видны сразу
  const shown =
    open ??
    (stale.length > 0 || lackOf(effectiveTask, params).length > 0 || wrongOf(effectiveTask, params) !== undefined);
  const hasTimeoutParam = visibleFields.some(([name]) => name === "timeout_sec");
  const hasStagnationBranch = !alone && step.on?.stagnation !== undefined;
  const showStagnationTimeout = hasStagnationBranch && !hasTimeoutParam;
  const prevShowStagnationRef = useRef(showStagnationTimeout);
  useEffect(() => {
    if (!prevShowStagnationRef.current && showStagnationTimeout) {
      setOpen(true);
    }
    prevShowStagnationRef.current = showStagnationTimeout;
  }, [showStagnationTimeout]);
  const extraCount = showStagnationTimeout ? 1 : 0;
  const compactCount = visibleFields.filter(([name, schema]) => !isWideParam(name, schema)).length + extraCount;
  const visibleParamCount = Object.keys(params).filter((name) => !isLinkedSession || visibleNames.has(name)).length;
  const n = visibleParamCount + (showStagnationTimeout && step.timeoutSec ? 1 : 0);
  const total = visibleFields.length + extraCount;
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
              task={effectiveTask}
              params={params}
              onChange={set}
              afterCompact={
                showStagnationTimeout && (
                  <MinutesField
                    label={t("agt.work.stagnationTimeoutStep")}
                    value={step.timeoutSec ?? null}
                    // Пусто — срок по умолчанию из задания (или ∞, если в задании не задан)
                    placeholder={
                      task.timeoutSec !== null && task.timeoutSec > 0
                        ? t("agt.work.stagnationFromTask", { n: minutes(task.timeoutSec) })
                        : t("agt.work.timeoutInfinite")
                    }
                    onChange={(timeoutSec) => {
                      const { timeoutSec: was, ...rest } = step;
                      if (timeoutSec !== null) change({ ...rest, timeoutSec });
                      else if (was !== undefined) change(rest);
                    }}
                  />
                )
              }
            />
          </div>
        </div>
      )}
    </>
  );
}
