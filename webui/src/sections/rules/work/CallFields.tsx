import { useId, useState } from "react";
import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Field } from "../../../form/Field";
import { typeOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { without } from "../model";
import { minutes, WAIT_MAX_SEC } from "./flow";
import { lackOf, staleOf, wrongOf, type Task } from "./tasks";

interface Props {
  step: RuleRunWork;
  task: Task;
  onChange: (step: RuleRunWork) => void;
}
/** С чем запустить задание: ссылка в строке, поля под ней. Строка остаётся короткой. */
export function CallFields({ step, task, onChange }: Props) {
  const t = useT();
  const { params = {} } = step;
  const [open, setOpen] = useState<boolean | null>(null);
  const stale = staleOf(task, params);
  // Чего-то не хватает — поля видны сразу
  const shown = open ?? (stale.length > 0 || lackOf(task, params).length > 0 || wrongOf(task, params) !== undefined);
  const n = Object.keys(params).length + (step.timeoutSec ? 1 : 0);
  const change = (next: RuleRunWork) => {
    setOpen(true);
    onChange(next);
  };
  const set = (values: Record<string, unknown>) => {
    const { params: was, ...rest } = step;
    if (Object.keys(values).length) change({ ...rest, params: values });
    else if (was) change(rest);
  };
  const put = (name: string, v: unknown) =>
    set(v === undefined || v === null || v === "" ? without(params, name) : { ...params, [name]: v });
  return (
    <>
      <button type="button" className="lk lk-act" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        {t("rules.work.params", { n })}
      </button>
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
          <div className="g">
            {task.fields.map(([name, schema]) =>
              typeOf(schema) === "array" && !schema.items?.enum ? (
                <Lines key={name} name={name} schema={schema} value={params[name]} onChange={(v) => put(name, v)} />
              ) : (
                <Field
                  key={name}
                  name={name}
                  schema={schema}
                  value={params[name]}
                  required={task.required.includes(name)}
                  onChange={(v) => put(name, v)}
                />
              ),
            )}
            <Wait
              value={step.timeoutSec ?? null}
              own={task.timeoutSec}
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

/** Сколько ждать исхода: человек вводит минуты, сервер хранит секунды. Пусто — срок самого задания. */
function Wait(props: { value: number | null; own: number | null; onChange: (sec: number | null) => void }) {
  const { value, own, onChange } = props;
  const t = useT();
  const id = useId();
  // Пока набирают, в поле то, что набрали: «1.» и «0» — ещё не число минут
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div>
      <label htmlFor={id}>{t("rules.work.wait")}</label>
      <input
        id={id}
        type="number"
        min={1}
        max={WAIT_MAX_SEC / 60}
        step="any"
        value={typed ?? (value === null ? "" : minutes(value))}
        placeholder={own === null ? t("rules.work.waitNone") : t("rules.work.waitOwn", { n: minutes(own) })}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          const sec = Math.round(Number(e.target.value) * 60);
          onChange(sec > 0 ? Math.min(WAIT_MAX_SEC, sec) : null);
        }}
      />
    </div>
  );
}

const split = (text: string) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
interface LinesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  onChange: (value: string[] | undefined) => void;
}
/** Несколько строк через запятую: набранное живёт здесь, чтобы запятая не пропадала. */
function Lines({ name, schema, value, onChange }: LinesProps) {
  const t = useT();
  const id = useId();
  const { label } = useFieldText();
  const [typed, setTyped] = useState<string | null>(null);
  const list = Array.isArray(value) ? value.map(String) : [];
  return (
    <div>
      <label htmlFor={id}>{label(name, schema)}</label>
      <input
        id={id}
        type="text"
        placeholder={t("rules.work.lines")}
        value={typed ?? list.join(", ")}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          const next = split(e.target.value);
          onChange(next.length ? next : undefined);
        }}
      />
    </div>
  );
}
