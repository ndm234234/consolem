import { useId } from "react";
import { Field } from "../../../form/Field";
import { typeOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { without } from "../model";
import { LinesInput } from "./LinesInput";
import type { Task } from "./tasks";

type Params = Readonly<Record<string, unknown>>;
interface Props {
  /** Чьи поля: задания или сценария */
  task: Pick<Task, "fields" | "required">;
  params: Params;
  onChange: (params: Record<string, unknown>) => void;
  /** Поле, которое не приняла система */
  bad?: { name: string; why: string } | undefined;
}
/** Поля запуска по схеме. Пустое поле в запуск не идёт. */
export function ParamFields({ task, params, onChange, bad }: Props) {
  const put = (name: string, v: unknown) =>
    onChange(v === undefined || v === null || v === "" ? without(params, name) : { ...params, [name]: v });
  return task.fields.map(([name, schema]) => {
    const required = task.required.includes(name);
    const error = bad?.name === name ? bad.why : undefined;
    const own = { name, schema, value: params[name], required, onChange: (v: unknown) => put(name, v) };
    return typeOf(schema) === "array" && !schema.items?.enum ? (
      <Lines key={name} {...own} error={error} />
    ) : (
      <Field key={name} {...own} error={error} />
    );
  });
}

interface LinesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  onChange: (value: string[] | undefined) => void;
}
/** Несколько строк. */
function Lines({ name, schema, value, required, error, onChange }: LinesProps) {
  const id = useId();
  const { label } = useFieldText();
  const list = Array.isArray(value) ? value.map(String) : [];
  return (
    <div>
      <label htmlFor={id}>
        {label(name, schema)}
        {required && " *"}
      </label>
      <LinesInput id={id} value={list} bad={!!error} onChange={(next) => onChange(next.length ? next : undefined)} />
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}
