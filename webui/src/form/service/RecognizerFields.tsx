import { useId } from "react";
import type { ProblemError } from "../../core/api/gen/contract.schemas";
import { pointerPath } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { SwitchRow } from "../detectors/rows";
import { useFieldError } from "../errorText";
import { typeOf, type FieldSchema } from "../schema";
import { useFieldText } from "../useFieldText";
import { fieldsOf, valueOf, type Problem } from "./recognizer";

type Values = Record<string, unknown>;

/** «Включён» — первым, до имени (docs/design-rules.md): подпись называет действие. */
export function RecognizerSwitch({
  schema,
  values,
  onChange,
}: {
  schema: FieldSchema;
  values: Values;
  onChange: (values: Values) => void;
}) {
  const t = useT();
  if (!schema.properties?.["enabled"]) return null;
  return (
    <SwitchRow
      label={t("svc.rec.enabled")}
      help={t("svc.rec.enabledHelp")}
      on={valueOf(schema, values, "enabled") === true}
      disabled={false}
      onChange={(on) => onChange({ ...values, enabled: on })}
    />
  );
}

interface Props {
  schema: FieldSchema;
  values: Values;
  /** Ошибки проверки до запроса */
  problems: Readonly<Record<string, Problem>>;
  /** Отказ сервера по полю */
  errors: readonly ProblemError[];
  onChange: (values: Values, field: string) => void;
}
/** Поля внешнего распознавателя по схеме вида: умолчания, пределы и подписи — из схемы. */
export function RecognizerFields({ schema, values, problems, errors, onChange }: Props) {
  return fieldsOf(schema).map(([name, p]) => (
    <Line
      key={name}
      name={name}
      schema={p}
      value={valueOf(schema, values, name)}
      problem={problems[name]}
      error={errors.find((e) => pointerPath(e.field ?? "").includes(name))}
      onChange={(v) => onChange({ ...values, [name]: v }, name)}
    />
  ));
}

interface LineProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  problem: Problem | undefined;
  error: ProblemError | undefined;
  onChange: (value: unknown) => void;
}
function Line({ name, schema: p, value, problem, error, onChange }: LineProps) {
  const t = useT();
  const id = useId();
  const { label, value: enumText } = useFieldText();
  const errorText = useFieldError();
  const why = problem ? t(problem.key, problem.params) : error ? errorText(error) : "";
  const bad = why ? { className: "dev-bad", "aria-invalid": true } : {};
  const warn = why && <p className="sub dev-addr-warn">{why}</p>;
  const type = typeOf(p);
  const text = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const caption = <label htmlFor={id}>{label(name, p)}</label>;
  if (p.enum)
    return (
      <div>
        {caption}
        <select
          id={id}
          value={text}
          onChange={(e) => onChange(p.enum?.find((x) => String(x) === e.target.value) ?? e.target.value)}
        >
          {p.enum.map((x) => (
            <option key={String(x)} value={String(x)}>
              {enumText(p, x)}
            </option>
          ))}
        </select>
      </div>
    );
  if (type === "integer" || type === "number")
    return (
      <div>
        {caption}
        <input
          id={id}
          type="number"
          step={type === "integer" ? 1 : "any"}
          min={p.minimum}
          max={p.maximum}
          value={text}
          {...bad}
          onChange={(e) => onChange(e.target.value)}
        />
        {warn}
      </div>
    );
  const secret = p.writeOnly === true;
  return (
    <div>
      {caption}
      <input
        id={id}
        type={secret ? "password" : "text"}
        {...(secret && { autoComplete: "new-password" })}
        maxLength={p.maxLength}
        value={text}
        {...bad}
        onChange={(e) => onChange(e.target.value)}
      />
      {secret && <p className="sub">{t("svc.rec.noPassword")}</p>}
      {warn}
    </div>
  );
}
