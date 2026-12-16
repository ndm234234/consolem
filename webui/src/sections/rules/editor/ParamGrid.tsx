import { useId } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { Field } from "../../../form/Field";
import { BrowseAnyServer } from "../../../form/files/AskServer";
import type { RuleWords } from "../words";
import type { Entry, FieldSchema } from "../../../form/schema";
import { isNumeric, limitError, limitValues } from "../limits";
import { useNamed } from "../words";
import { ScheduleSelect } from "../schedule/ScheduleSelect";
import { EndEvents } from "./EndEvents";

interface GridProps {
  fields: readonly Entry[];
  required: readonly string[];
  values: Readonly<Record<string, unknown>>;
  words: RuleWords;
  onChange: (values: Record<string, unknown>) => void;
}
/** Параметры команды, которую консоль не знает: форма по её описанию. */
export function ParamGrid({ fields, required, values, words, onChange }: GridProps) {
  const named = useNamed();
  const t = useT();
  if (!fields.length) return null;
  const set = (name: string, value: unknown) =>
    onChange(
      Object.fromEntries(Object.entries({ ...values, [name]: value }).filter(([, v]) => v !== undefined && v !== null)),
    );
  return (
    <div className="rl-f rl-params">
      <div className="g">
        {fields.map(([name, raw]) => {
          const schema = named(name, raw);
          const need = required.includes(name);
          if (name === "scheduleId")
            return (
              <div key={name}>
                <label>{t("rules.cond.time")}</label>
                <ScheduleSelect
                  label={t("rules.cond.time")}
                  value={text(values[name])}
                  onChange={(v) => set(name, v)}
                />
              </div>
            );
          if (name === "endEvents")
            return <EndEvents key={name} value={values[name]} words={words} until onChange={(v) => set(name, v)} />;
          if (schema.format === "server-file" || schema.format === "server-folder")
            return <PathField key={name} schema={schema} value={text(values[name])} onChange={(v) => set(name, v)} />;
          const code = limitError(schema, values[name]);
          const limits = limitValues(schema);
          return (
            <Field
              key={name}
              name={name}
              schema={schema}
              value={values[name]}
              required={need}
              error={code ? t(`rules.mf.err.${code}`, limits) : undefined}
              hint={
                !code && isNumeric(schema) && schema.maximum !== undefined ? (
                  <small className="sub">
                    {t(schema.minimum === undefined ? "rules.limit.hintMost" : "rules.limit.hint", limits)}
                  </small>
                ) : undefined
              }
              readOnly={schema.readOnly ?? false}
              onChange={(v) => set(name, v)}
            />
          );
        })}
      </div>
    </div>
  );
}
/** Путь на сервере: чьи папки показать, спрашивает само окно. */
function PathField(props: { schema: FieldSchema; value: string; onChange: (v: string | undefined) => void }) {
  const id = useId();
  const text = useText();
  const { schema, value, onChange } = props;
  return (
    <div>
      <label htmlFor={id}>{text(schema["x-label"])}</label>
      <div className="gb-in">
        <input id={id} value={value} onChange={(e) => onChange(e.target.value || undefined)} />
        <BrowseAnyServer
          mode={schema.format === "server-file" ? "file" : "folder"}
          start={value}
          onPick={(picked) => onChange(picked)}
        />
      </div>
    </div>
  );
}
const text = (v: unknown) => (typeof v === "string" ? v : "");
