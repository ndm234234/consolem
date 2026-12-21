import { useId, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { FieldSchema } from "../../form/schema";
import { widgetOf } from "../../form/schema";
import { useFieldText } from "../../form/useFieldText";
import { useValueText } from "../../form/useValueText";
import { setValue, useBulk } from "./draft";
import { spread } from "./fields";

interface FieldProps {
  units: readonly Unit[];
  name: string;
  schema: FieldSchema;
  /** Под полем вместо значений у объектов */
  note?: ReactNode;
  focus?: boolean;
  /** Своя подпись вместо подписи схемы */
  title?: string;
}
/** Поле по схеме, одно на всех. */
export function BulkField({ units, name, schema, note, focus = false, title }: FieldProps) {
  const t = useT();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const widget = widgetOf(schema);
  const label = title ?? fieldText.label(name, schema);
  const said = (v: unknown) =>
    name === "enabled" ? t(v === false ? "common.no" : "common.yes") : valueText({ ...schema, writeOnly: false }, v);
  const options =
    widget === "switch"
      ? [true, false].map((v) => ({ value: v, label: said(v) }))
      : widget === "select"
        ? (schema.enum ?? []).map((v) => ({ value: v, label: said(v) }))
        : null;
  return options ? (
    <BulkSelect units={units} name={name} label={label} options={options} said={said} />
  ) : (
    <BulkInput units={units} name={name} label={label} schema={schema} said={said} note={note} focus={focus} />
  );
}

interface Common {
  units: readonly Unit[];
  name: string;
  label: string;
  said: (value: unknown) => string;
  /** Значение объекта сейчас, если смысл поля зависит и от других полей */
  now?: ((unit: Unit) => unknown) | undefined;
  secret?: boolean;
}
export function BulkSelect({
  options,
  note,
  ...rest
}: Common & { options: readonly { value: unknown; label: string; disabled?: boolean }[]; note?: ReactNode }) {
  const t = useT();
  const id = useId();
  const value = useBulk((s) => s.change.values[rest.name]);
  const mixed = spread(rest.units, rest.name, rest.now).length > 1;
  const at = value === undefined ? -1 : options.findIndex((o) => o.value === value);
  return (
    <Box id={id} {...rest} note={note} planText={(v) => options.find((o) => o.value === v)?.label ?? rest.said(v)}>
      <select id={id} value={at} onChange={(e) => setValue(rest.name, options[Number(e.target.value)]?.value)}>
        <option value={-1}>{t(mixed ? "bulk.mixed" : "bulk.keep")}</option>
        {options.map((o, i) => (
          <option key={i} value={i} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </Box>
  );
}

function BulkInput({ schema, focus, ...rest }: Common & { schema: FieldSchema; note: ReactNode; focus: boolean }) {
  const t = useT();
  const id = useId();
  const value = useBulk((s) => s.change.values[rest.name]);
  const secret = widgetOf(schema) === "password";
  const number = widgetOf(schema) === "number";
  const mixed = !secret && spread(rest.units, rest.name).length > 1;
  return (
    <Box id={id} {...rest} secret={secret}>
      <input
        id={id}
        autoFocus={focus}
        type={secret ? "password" : number ? "number" : "text"}
        autoComplete={secret ? "new-password" : "off"}
        min={schema.minimum}
        max={schema.maximum}
        placeholder={t(mixed ? "bulk.mixed" : "bulk.keep")}
        value={typeof value === "string" || typeof value === "number" ? value : ""}
        onChange={({ target: { value: typed } }) =>
          setValue(rest.name, typed === "" ? undefined : number ? Number(typed) : typed)
        }
      />
    </Box>
  );
}

function Box({
  id,
  units,
  name,
  label,
  said,
  now,
  planText = said,
  secret,
  note,
  children,
}: Common & { id: string; note?: ReactNode; planText?: (value: unknown) => string; children: ReactNode }) {
  const t = useT();
  const set = useBulk((s) => name in s.change.values);
  const planned = useBulk((s) => s.planned);
  const byPlan = planned?.values[name];
  const values = spread(units, name, now);
  const list = values.map(({ value, n }) => `${said(value)} ×${n}`);
  return (
    <div className={set ? "bk-set" : undefined}>
      <label htmlFor={id}>{label}</label>
      {children}
      {note ? (
        <div className="bk-hint">{note}</div>
      ) : values.length > 1 ? (
        <div className="bk-hint bk-mixed">{t("bulk.differ", { list: list.join(" · ") })}</div>
      ) : (
        <div className="bk-hint">{t("bulk.sameAll", { value: said(values[0]?.value) })}</div>
      )}
      {planned && byPlan !== undefined && (
        <div className="bk-hint bk-plan">
          {t("bulk.planned", { value: secret ? "••••••••" : planText(byPlan), n: planned.n })}
        </div>
      )}
    </div>
  );
}
