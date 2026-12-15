import { useState } from "react";
import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useFieldText } from "../../../form/useFieldText";
import { minutes } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { without } from "../model";
import { ParamFields } from "./ParamFields";
import { lackOf, staleOf, wrongOf, type Task } from "./tasks";
import { useSourceText } from "./useSourceText";
import "./work.css";

interface Props {
  step: RuleRunWork;
  task: Task;
  onChange: (step: RuleRunWork) => void;
}
/** С чем запустить задание: ссылка в строке, поля под ней. Строка остаётся короткой. */
export function CallFields({ step, task, onChange }: Props) {
  const t = useT();
  const { params = {}, paramsFrom = {} } = step;
  const source = useSourceText();
  const { label } = useFieldText();
  const [open, setOpen] = useState<boolean | null>(null);
  const stale = staleOf(task, step);
  // Чего-то не хватает — поля видны сразу
  const shown = open ?? (stale.length > 0 || lackOf(task, step).length > 0 || wrongOf(task, params) !== undefined);
  const n = Object.keys({ ...params, ...paramsFrom }).length + (step.timeoutSec ? 1 : 0);
  const change = (next: RuleRunWork) => {
    setOpen(true);
    onChange(next);
  };
  const set = (values: Record<string, unknown>) => {
    const { params: was, ...rest } = step;
    if (Object.keys(values).length) change({ ...rest, params: values });
    else if (was) change(rest);
  };
  const dropSource = (name: string) => {
    const { paramsFrom: was = {}, ...rest } = step;
    const left = Object.entries(was).filter(([key]) => key !== name);
    change(left.length ? { ...rest, paramsFrom: Object.fromEntries(left) } : rest);
  };
  const drop = (name: string) => (name in paramsFrom ? dropSource(name) : set(without(params, name)));
  // Поле из события заполняет система: второго значения у него не бывает
  const sourced = task.fields.filter(([name]) => name in paramsFrom);
  const typed = { ...task, fields: task.fields.filter(([name]) => !(name in paramsFrom)) };
  return (
    <>
      <button type="button" className="lk lk-act" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        {t("rules.work.params", { n })}
      </button>
      {shown && (
        <div className="wk-call">
          {stale.map((field) => (
            <p key={field} className="sub">
              {t("rules.work.stale", { field, value: source(paramsFrom[field]) || JSON.stringify(params[field]) })}{" "}
              <button type="button" className="lk lk-act" onClick={() => drop(field)}>
                {t("rules.work.dropValue")}
              </button>
            </p>
          ))}
          {sourced.map(([name, schema]) => (
            <p key={name} className="sub">
              {t("rules.work.fromEvent", { field: label(name, schema), source: source(paramsFrom[name]) })}{" "}
              <button type="button" className="lk lk-act" onClick={() => drop(name)}>
                {t("rules.work.dropValue")}
              </button>
            </p>
          ))}
          <div className="g">
            <ParamFields task={typed} params={params} onChange={set} />
            <MinutesField
              label={t("rules.work.wait")}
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
          </div>
        </div>
      )}
    </>
  );
}
