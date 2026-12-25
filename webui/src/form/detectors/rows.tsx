import { useId, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { percent, withSize, type Size } from "./size";
import { Switch } from "../Field";

export function Section({ title, after, children }: { title: string; after?: ReactNode; children: ReactNode }) {
  return (
    <section className="dw-sec" aria-label={title}>
      <h4>
        {title}
        {after}
      </h4>
      {children}
    </section>
  );
}
export function Help({ children }: { children: ReactNode }) {
  return <p className="sub dw-help">{children}</p>;
}

interface NumberProps {
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step?: number | "any" | undefined;
  disabled?: boolean | undefined;
  id?: string;
  /** undefined — поле очистили */
  onChange: (value: number | undefined) => void;
  /** Поле может быть пустым */
  empty?: boolean;
  /** Число вне пределов не берём; иначе берём ближайший предел */
  strict?: boolean;
}
/** Число: вне пределов — предел, у целого — без дробной части. Ушли из поля — видно значение. */
export function NumberInput(props: NumberProps) {
  const { label, value, min, max, step = 1, disabled, id, empty = false, strict = false, onChange } = props;
  const take = (n: number) => {
    const exact = step === "any" || step % 1 !== 0 ? n : Math.round(n);
    const within = Math.min(max, Math.max(min, exact));
    if (!strict || within === n) onChange(within);
  };
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      aria-label={id ? undefined : label}
      disabled={disabled}
      placeholder={empty ? "—" : undefined}
      value={typed ?? value ?? ""}
      onChange={(e) => {
        const text = e.target.value;
        setTyped(text);
        if (text !== "") take(Number(text));
        else if (empty) onChange(undefined);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

export function NumberRow({ unit, help, ...input }: NumberProps & { unit?: string; help?: string | undefined }) {
  const id = useId();
  return (
    <div className="dw-f dw-num">
      <label htmlFor={id}>{input.label}</label>
      <span className="dw-in">
        <NumberInput {...input} id={id} />
        {unit && <span>{unit}</span>}
      </span>
      {help && <Help>{help}</Help>}
    </div>
  );
}

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  help: string;
  disabled: boolean;
  onChange: (value: number) => void;
}
export function RangeRow({ label, value, min, max, unit = "", help, disabled, onChange }: RangeProps) {
  const id = useId();
  return (
    <div className="dw-f">
      <label htmlFor={id}>
        {label} <b>{`${value}${unit}`}</b>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <Help>{help}</Help>
    </div>
  );
}

interface SwitchProps {
  label: string;
  /** Подпись на экране короче названия */
  short?: string | undefined;
  on: boolean;
  help?: string | undefined;
  /** Подпись ниже переключателя, как у списков */
  list?: boolean;
  /** Подпись у правого края, как у остальных полей */
  apart?: boolean;
  /** Свойство, к которому приводит отказ сервера (ui/reachField.ts) */
  field?: string;
  disabled: boolean;
  onChange: (on: boolean) => void;
}
export function SwitchRow({
  label,
  short,
  on,
  help,
  list = false,
  apart = false,
  field,
  disabled,
  onChange,
}: SwitchProps) {
  const id = useId();
  return (
    <div
      className={["dw-f", list ? "dw-lst-f" : !apart && "dw-arc-f", disabled && "dis"].filter(Boolean).join(" ")}
      data-field={field}
    >
      <label className="dw-swl">
        <Switch on={on} labelId={id} disabled={disabled} onChange={() => onChange(!on)} />
        {short}
        <span id={id} hidden={short !== undefined}>
          {label}
        </span>
      </label>
      {help && <Help>{help}</Help>}
    </div>
  );
}

interface SegProps<T extends string> {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  help?: string | undefined;
  disabled: boolean;
  onChange: (value: T) => void;
  /** Между выбором и пояснением */
  children?: ReactNode;
}
export function SegRow<T extends string>(props: SegProps<T>) {
  const { label, value, options, help, disabled, onChange, children } = props;
  const id = useId();
  return (
    <div className="dw-f" role="group" aria-labelledby={id}>
      <label id={id}>{label}</label>
      <span className="dw-seg">
        {options.map(([code, text]) => (
          <button
            key={code}
            type="button"
            className={code === value ? "on" : ""}
            aria-pressed={code === value}
            disabled={disabled}
            onClick={() => onChange(code)}
          >
            {text}
          </button>
        ))}
      </span>
      {children}
      {help && <Help>{help}</Help>}
    </div>
  );
}

const CLASSES = ["person", "car", "bike"] as const;
/** Классы объектов; поля нет — все. */
export function ClassChips({
  value,
  disabled,
  onChange,
}: {
  value: unknown;
  disabled: boolean;
  onChange: (value: string[]) => void;
}) {
  const t = useT();
  const on: unknown[] = Array.isArray(value) ? value : [...CLASSES];
  return (
    <div className="dw-chips" role="group" aria-label={t("det.classes")}>
      {CLASSES.map((c) => (
        <button
          key={c}
          type="button"
          className={on.includes(c) ? "dw-chip on" : "dw-chip"}
          aria-pressed={on.includes(c)}
          disabled={disabled}
          onClick={() => onChange(CLASSES.filter((x) => (x === c ? !on.includes(x) : on.includes(x))))}
        >
          {on.includes(c) && <Icon name="check" size={12} />}
          {t(`det.class.${c}`)}
        </button>
      ))}
    </div>
  );
}

/** «Не меньше» и «Не больше» в процентах кадра. */
export function SizeRows({ size, disabled, onChange }: { size: Size; disabled: boolean; onChange: (s: Size) => void }) {
  const t = useT();
  return (["min", "max"] as const).map((part) => {
    const free = size[part].every((v) => v === (part === "min" ? 0 : 1));
    const label = t(`det.size.${part}`);
    const input = (axis: 0 | 1) => (
      <NumberInput
        label={t(axis ? "det.size.height" : "det.size.width", { part: label })}
        min={0}
        max={100}
        step={0.5}
        disabled={disabled}
        value={percent(size[part][axis])}
        onChange={(n) => {
          const [w, h] = size[part];
          if (n !== undefined) onChange(withSize(size, part, axis ? [w, n / 100] : [n / 100, h]));
        }}
      />
    );
    return (
      <div className="dw-sz-r" key={part}>
        <span>{label}</span>
        <span className="dw-in">
          {input(0)}
          <span>×</span>
          {input(1)}
          <span>{t("det.ofFrame")}</span>
        </span>
        {free && <span className="sub dw-nolim">{t("det.noLimit")}</span>}
      </div>
    );
  });
}
