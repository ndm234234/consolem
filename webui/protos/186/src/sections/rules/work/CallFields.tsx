import { useState } from "react";
import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { minutes } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { without } from "../model";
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
  onChange: (step: RuleRunWork) => void;
}
/** С чем запустить задание: ссылка в строке, поля под ней. Строка остаётся короткой. */
export function CallFields({ step, task, alone = false, eventHint, onChange }: Props) {
  const t = useT();
  const { params = {} } = step;
  const [open, setOpen] = useState<boolean | null>(null);
  const stale = staleOf(task, params);
  // Чего-то не хватает — поля видны сразу
  const shown = open ?? (stale.length > 0 || lackOf(task, params).length > 0 || wrongOf(task, params) !== undefined);
  const hasTimeoutParam = task.fields.some(([name]) => name === "timeout_sec");
  const compactCount =
    task.fields.filter(([name, schema]) => !isWideParam(name, schema)).length + (hasTimeoutParam ? 0 : 1);
  const n = Object.keys(params).length + (!hasTimeoutParam && step.timeoutSec ? 1 : 0);
  const total = task.fields.length + (hasTimeoutParam ? 0 : 1);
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
              task={task}
              params={params}
              onChange={set}
              afterCompact={
                !hasTimeoutParam ? (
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
                ) : undefined
              }
            />
          </div>
        </div>
      )}
    </>
  );
}
