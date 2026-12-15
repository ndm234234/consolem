import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Field } from "../../../form/Field";
import { typeOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { without } from "../model";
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

const split = (text: string) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
interface LinesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  onChange: (value: string[] | undefined) => void;
}
/** Несколько строк через запятую: набранное живёт здесь, чтобы запятая не пропадала. */
function Lines({ name, schema, value, required, error, onChange }: LinesProps) {
  const t = useT();
  const id = useId();
  const { label } = useFieldText();
  const [typed, setTyped] = useState<string | null>(null);
  const list = Array.isArray(value) ? value.map(String) : [];
  return (
    <div>
      <label htmlFor={id}>
        {label(name, schema)}
        {required && " *"}
      </label>
      <input
        id={id}
        type="text"
        className={error ? "bad sf-bad" : undefined}
        aria-invalid={error ? true : undefined}
        placeholder={t("rules.work.lines")}
        value={typed ?? list.join(", ")}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          const next = split(e.target.value);
          onChange(next.length ? next : undefined);
        }}
      />
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}
