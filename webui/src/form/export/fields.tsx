import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import type { Problem } from "../../core/api/gen/contract.schemas";
import type { Ordering } from "./useOrder";
import { useErrorText } from "./useErrorText";

export function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="card">
      <div className="ch">
        {title}
        {note && (
          <span className="sub" style={{ fontWeight: 400 }}>
            {note}
          </span>
        )}
      </div>
      <div className="cb">{children}</div>
    </div>
  );
}

/** Подпись слева, поле справа. */
export function Line({
  label,
  help,
  error,
  off = false,
  children,
}: {
  label: string;
  help?: string;
  /** Ошибка поля — в его же строке: под чертой её приняли бы за ошибку соседа */
  error?: ReactNode;
  off?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ln exp-ln" data-off={off ? "" : undefined}>
      <div>
        {label}
        {help && <small>{help}</small>}
        {error}
      </div>
      {children}
    </div>
  );
}

export function Check({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="chk">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
      />{" "}
      {label}
    </label>
  );
}

export function Select({
  label,
  value,
  options,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [value: string, label: string])[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    >
      {options.map(([id, text]) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </select>
  );
}

interface LateProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  /** false — значение не подошло, поле вернётся к прежнему */
  onDone: (value: string) => boolean;
}
/** Значение уходит, когда из поля ушли или нажали Enter. */
export function LateInput({ value, onDone, ...rest }: LateProps) {
  return (
    <input
      key={value}
      {...rest}
      defaultValue={value}
      onBlur={(e) => {
        if (e.target.value !== value && !onDone(e.target.value)) e.target.value = value;
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

export function NumberInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <LateInput
      type="text"
      inputMode="decimal"
      className="exp-num"
      aria-label={label}
      value={String(value)}
      onDone={(text) => {
        const n = Number(text.replace(",", "."));
        if (text.trim() === "" || !(n >= 0)) return false;
        onChange(n);
        return true;
      }}
    />
  );
}

/** Подпись над полем. */
export function Labelled({
  label,
  required,
  wide = false,
  children,
}: {
  label: string;
  required?: string | false;
  wide?: boolean;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div style={wide ? { gridColumn: "1/-1" } : undefined}>
      <label htmlFor={id}>
        {label} {required && <span className="exp-req">{required}</span>}
      </label>
      {children(id)}
    </div>
  );
}

export function Errors({ ordering, list }: { ordering: Ordering; list: readonly Problem[] }) {
  const errorText = useErrorText(ordering.grant);
  return list.map((e, i) => (
    <p key={i} className="exp-err" role="alert">
      {errorText(e)}
    </p>
  ));
}
