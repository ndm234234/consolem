import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import type { useFocusable } from "../../ui/fieldFocus";
import { NumberDone } from "../../ui/NumberDone";

interface InputProps {
  label: MessageKey;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  hint?: MessageKey;
  type?: "text" | "password" | "number";
  placeholder?: string;
  value: unknown;
  disabled?: boolean;
  onChange: (value: string) => void;
  /** Поле, в которое ставят фокус снаружи (текстовое) */
  focus?: ReturnType<typeof useFocusable>;
}
/** Подпись, поле и пояснение под ним. */
export function Input({
  label,
  field,
  hint,
  type = "text",
  placeholder,
  value,
  disabled = false,
  onChange,
  focus,
}: InputProps) {
  const t = useT();
  const id = useId();
  const shown = typeof value === "string" || typeof value === "number" ? value : "";
  return (
    <div data-field={field}>
      <label htmlFor={id}>{t(label)}</label>
      {type === "number" ? (
        <NumberDone
          id={id}
          placeholder={placeholder}
          autoComplete="off"
          value={shown}
          disabled={disabled}
          onDone={onChange}
        />
      ) : (
        <input
          {...focus}
          id={id}
          type={type}
          placeholder={placeholder}
          autoComplete={type === "password" ? "new-password" : "off"}
          value={shown}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <div className="bk-hint">{t(hint)}</div>}
    </div>
  );
}

interface ChoiceProps {
  label: MessageKey;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  hint?: MessageKey | undefined;
  value: string;
  disabled?: boolean;
  options: { id: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
}
export function Choice({ label, field, hint, value, disabled = false, options, onChange }: ChoiceProps) {
  const t = useT();
  const id = useId();
  const known = options.some((o) => o.id === value);
  return (
    <div data-field={field}>
      <label htmlFor={id}>{t(label)}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{value || "—"}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <div className="bk-hint">{t(hint)}</div>}
    </div>
  );
}

/** Значение, которое здесь не меняют. */
export function Fixed({ label, hint, value }: { label: MessageKey; hint?: MessageKey; value: string }) {
  const t = useT();
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} value={value} readOnly disabled />
      {hint && <div className="bk-hint">{t(hint)}</div>}
    </div>
  );
}

interface CardsProps<T extends string> {
  name: string;
  two?: boolean;
  className?: string;
  value: T;
  options: { id: T; label: string; about: string }[];
  onChange: (value: T) => void;
}
/** Выбор карточками: название и что это значит. */
export function ChoiceCards<T extends string>({
  name,
  two = false,
  className = "",
  value,
  options,
  onChange,
}: CardsProps<T>) {
  return (
    <div className={`an-kinds ${two ? "an-kinds-2" : ""} ${className}`}>
      {options.map((o) => (
        <label key={o.id} className={o.id === value ? "an-kind on" : "an-kind"}>
          <input type="radio" name={name} checked={o.id === value} onChange={() => onChange(o.id)} />
          <span>
            <b>{o.label}</b>
            <small>{o.about}</small>
          </span>
        </label>
      ))}
    </div>
  );
}
