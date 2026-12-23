import { useId, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";
import { useT } from "../core/i18n/I18n";
import type { useFocusable } from "../ui/fieldFocus";
import { Suggest } from "../ui/Suggest";
import { ChangedMark } from "./ChangedMark";
import { PathInput, type PathOwner } from "./files/PathInput";
import { RefField, useNames } from "./RefField";
import { ScheduleField } from "./ScheduleField";
import { isNullable, refOf, typeOf, widgetOf, type FieldSchema } from "./schema";
import { useFieldText } from "./useFieldText";
import { unitLabel, useValueText } from "./useValueText";
import { JsonInput } from "./JsonInput";
import { Notes } from "./FieldNotes";
import { UploadField } from "./UploadField";

export interface FieldProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  readOnly?: boolean;
  required?: boolean;
  error?: string | undefined;
  /** Секрет на сервере задан */
  secretSet?: boolean;
  /** Откуда унаследовано */
  inherited?: string | undefined;
  /** Подпись поля, которое сбросит смена этого */
  resets?: string | undefined;
  /** Подпись вместо подписи схемы */
  label?: string | undefined;
  /** С описанием из схемы */
  described?: boolean | undefined;
  /** Подсказка под полем */
  hint?: ReactNode;
  /** Пустой вариант списка со своей подписью: выбрать его — убрать значение (поле без умолчания) */
  emptyLabel?: string | undefined;
  /** Варианты списка, которых сейчас нет: видны с этой подписью, но не выбираются */
  gone?: Readonly<Record<string, string>> | undefined;
  /** Пояснения к вариантам examples. Есть — поле всегда список, и пока вариантов нет */
  notes?: Readonly<Record<string, string>> | undefined;
  /** Единица — справа от поля, а не в подписи */
  unitAfter?: boolean | undefined;
  self?: ({ uid: string; domainId: string | null } & PathOwner) | null;
  /** Значение другое, чем на сервере */
  changed?: boolean;
  /** Фокус снаружи: «Изменить короткое имя» из меню, когда строки объекта нет в дереве */
  focus?: ReturnType<typeof useFocusable> | undefined;
}

/** Поле формы по схеме. */
export function Field(props: FieldProps) {
  const { name, schema, value, onChange, readOnly = false, required = false, error, secretSet = false } = props;
  const t = useT();
  const fieldText = useFieldText();
  const intl = useIntl();
  const valueText = useValueText();
  const id = useId();
  // Текст числа, пока его набирают: стёртое поле не заполняется снова значением по умолчанию
  const [typed, setTyped] = useState<string | null>(null);
  const uids = readOnly && refOf(schema) ? [value].flat().filter((x): x is string => typeof x === "string") : [];
  const names = useNames(uids);
  const label = props.label ?? fieldText.label(name, schema);
  const bad = error !== undefined;
  const cls = bad ? "bad sf-bad" : undefined;
  const notes = <Notes {...props} />;
  const measure = schema["x-ui-unit"] && unitLabel(intl.messages, schema["x-ui-unit"]);
  const after = props.unitAfter && measure && !readOnly;
  const caption = (
    <label htmlFor={id}>
      {label}
      {required && " *"}
      {measure && !after && <span className="sub"> {measure}</span>}
      {props.changed && <ChangedMark />}
    </label>
  );
  const box = (control: ReactNode, wide = false) => (
    <div className={wide ? "sf-wide" : undefined} data-field={props.focus?.["data-field"]}>
      {caption}
      {after ? (
        <div className="gb-in">
          {control}
          <span>{measure}</span>
        </div>
      ) : (
        control
      )}
      {notes}
      {props.hint}
    </div>
  );
  if (readOnly) {
    const shown = valueText(schema, value, secretSet);
    const refs = uids.map((uid) => names.get(uid) ?? uid).join(", ");
    return box(
      shown.length > 60 ? (
        <textarea id={id} rows={2} readOnly disabled value={shown} />
      ) : (
        <input id={id} type="text" readOnly disabled value={refOf(schema) ? refs || "—" : shown} />
      ),
    );
  }
  const string = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const common = { id, className: cls, "aria-invalid": bad || undefined };

  switch (widgetOf(schema)) {
    case "switch":
      return (
        <div className="ln ln-sw" data-field={props.focus?.["data-field"]}>
          <div>
            <span id={id}>{label}</span>
            <SwitchNote id={`${id}note`}>
              {props.changed && <ChangedMark />}
              {notes}
            </SwitchNote>
          </div>
          <Switch
            on={value === true}
            labelId={id}
            noteId={`${id}note`}
            onChange={() => {
              onChange(value !== true);
            }}
          />
        </div>
      );
    case "select":
      return box(
        <select
          {...common}
          value={string}
          onChange={(e) => {
            const picked = schema.enum?.find((x) => String(x) === e.target.value);
            onChange(picked ?? (isNullable(schema) ? null : undefined));
          }}
        >
          {(props.emptyLabel !== undefined || isNullable(schema) || value === null || value === undefined) && (
            <option value="">{props.emptyLabel ?? "—"}</option>
          )}
          {string !== "" && !schema.enum?.some((x) => String(x) === string) && <option value={string}>{string}</option>}
          {schema.enum?.map((x) => (
            <option key={x} value={x} disabled={props.gone?.[String(x)] !== undefined}>
              {props.gone?.[String(x)] ?? fieldText.value(schema, x)}
            </option>
          ))}
        </select>,
      );
    case "multiselect": {
      const items = schema.items ?? {};
      const on: unknown[] = Array.isArray(value) ? value : [];
      return box(
        <div className={bad ? "sf-multi bad sf-bad" : "sf-multi"} id={id}>
          {items.enum?.map((x) => (
            <label className="chk" key={x}>
              <input
                type="checkbox"
                checked={on.includes(x)}
                onChange={() => {
                  // Отмеченные — в порядке схемы, как в старой
                  const all = items.enum ?? [];
                  const rank = (v: unknown) => (all.includes(v as never) ? all.indexOf(v as never) : all.length);
                  const next = on.includes(x) ? on.filter((v) => v !== x) : [...on, x];
                  onChange(next.toSorted((a, b) => rank(a) - rank(b)));
                }}
              />{" "}
              {fieldText.value(items, x)}
            </label>
          ))}
        </div>,
      );
    }
    case "ref":
    case "refs": {
      const multiple = widgetOf(schema) === "refs";
      const list = (Array.isArray(value) ? value : value ? [value] : []).map(String);
      return box(
        <RefField
          schema={schema}
          id={id}
          value={list}
          multiple={multiple}
          bad={bad}
          self={props.self ?? null}
          onChange={(next) => {
            onChange(multiple ? next : (next[0] ?? null));
          }}
        />,
      );
    }
    case "schedule":
      return box(<ScheduleField id={id} bad={bad} value={string} onChange={onChange} />);
    case "upload":
      return box(<UploadField id={id} bad={bad} value={string} onChange={onChange} />, true);
    case "path":
      return box(
        <PathInput
          {...common}
          mode={schema.format === "server-file" ? "file" : "folder"}
          owner={props.self ?? null}
          placeholder={schema.examples?.map(String)[0]}
          maxLength={schema.maxLength}
          value={string}
          onChange={(next) => onChange(next === "" && isNullable(schema) ? null : next)}
        />,
      );
    case "textarea":
      return box(
        <textarea
          {...common}
          rows={3}
          maxLength={schema.maxLength}
          value={string}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        />,
        true,
      );
    case "password":
      return box(
        <input
          {...common}
          type="password"
          autoComplete="new-password"
          value={string}
          placeholder={secretSet ? t("field.secretPlaceholder") : undefined}
          onChange={(e) => {
            onChange(e.target.value || undefined);
          }}
        />,
      );
    case "number":
      return box(
        <input
          {...common}
          {...props.focus}
          type="number"
          step={typeOf(schema) === "integer" ? 1 : "any"}
          min={schema.minimum}
          max={schema.maximum}
          value={typed ?? string}
          onBlur={() => {
            setTyped(null);
          }}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange(e.target.value === "" ? (isNullable(schema) ? null : undefined) : Number(e.target.value));
          }}
        />,
      );
    case "json":
      return box(<JsonInput id={id} bad={bad} value={value} onChange={onChange} />);
    default:
      if (props.notes || (schema.examples && schema.examples.length > 1))
        return box(
          <Suggest
            {...common}
            value={string}
            options={(schema.examples ?? []).map(String)}
            notes={props.notes}
            onChange={(next) => {
              onChange(next === "" && isNullable(schema) ? null : next);
            }}
          />,
        );
      return box(
        <input
          {...common}
          {...props.focus}
          type="text"
          placeholder={schema.examples?.map(String)[0]}
          maxLength={schema.maxLength}
          value={string}
          onChange={(e) => {
            onChange(e.target.value === "" && isNullable(schema) ? null : e.target.value);
          }}
        />,
      );
  }
}

interface SwitchProps {
  on: boolean;
  /** Элемент с подписью, без пометок: его текст — имя переключателя для программы чтения с экрана */
  labelId: string;
  /** Пометки и подсказка (SwitchNote): программа чтения с экрана читает их после имени */
  noteId?: string;
  /** Виден, но не меняется */
  disabled?: boolean;
  title?: string | undefined;
  onChange: () => void;
}
/** Пометка «изменено» и подсказка рядом с подписью переключателя: в его имя они не входят. */
export function SwitchNote({ id, children }: { id: string; children: ReactNode }) {
  return (
    <span id={id} style={{ display: "contents" }}>
      {children}
    </span>
  );
}
export function Switch({ on, labelId, noteId, disabled = false, title, onChange }: SwitchProps) {
  return (
    <div
      className={["sw", on && "on", disabled && "cs-sw-ro"].filter(Boolean).join(" ")}
      title={title}
      aria-disabled={disabled || undefined}
      role="switch"
      tabIndex={0}
      aria-checked={on}
      aria-labelledby={labelId}
      aria-describedby={noteId}
      onClick={disabled ? undefined : onChange}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        onChange();
      }}
    />
  );
}
