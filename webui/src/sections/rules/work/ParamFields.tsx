import { useId } from "react";
import { Field } from "../../../form/Field";
import { typeOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { without } from "../model";
import { LinesInput } from "./LinesInput";
import type { Task } from "./tasks";

type Params = Readonly<Record<string, unknown>>;
interface Props {
  task: Pick<Task, "fields" | "required">;
  params: Params;
  onChange: (params: Record<string, unknown>) => void;
}
/** Поля запуска по схеме. Пустое поле в запуск не идёт. */
export function ParamFields({ task, params, onChange }: Props) {
  const put = (name: string, v: unknown) =>
    onChange(v === undefined || v === null || v === "" ? without(params, name) : { ...params, [name]: v });
  return task.fields.map(([name, schema]) => {
    const required = task.required.includes(name);
    const own = { name, schema, value: params[name], required, onChange: (v: unknown) => put(name, v) };
    return typeOf(schema) === "array" && !schema.items?.enum ? (
      <Lines key={name} {...own} />
    ) : (
      <Field key={name} {...own} />
    );
  });
}

interface LinesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  onChange: (value: string[] | undefined) => void;
}
/** Несколько строк. */
function Lines({ name, schema, value, required, onChange }: LinesProps) {
  const id = useId();
  const { label } = useFieldText();
  const list = Array.isArray(value) ? value.map(String) : [];
  return (
    <div>
      <label htmlFor={id}>
        {label(name, schema)}
        {required && " *"}
      </label>
      <LinesInput id={id} value={list} bad={false} onChange={(next) => onChange(next.length ? next : undefined)} />
    </div>
  );
}
