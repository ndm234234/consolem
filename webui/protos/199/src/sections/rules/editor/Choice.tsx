import type { ReactNode } from "react";

export type Option = readonly [id: string, label: ReactNode, disabled?: boolean];
export interface ChoiceProps {
  label: string;
  value: string;
  options: readonly Option[];
  /** Подпись видна перед списком */
  titled?: boolean | undefined;
  /** Выбранного объекта больше нет */
  bad?: boolean;
  onChange: (value: string) => void;
}
/** Список значений в поле шага. */
export function Choice({ label, value, options, titled = false, bad = false, onChange }: ChoiceProps) {
  return (
    <div className={titled ? "rl-f rl-dflt" : "rl-f"}>
      {titled && `${label} `}
      <select
        aria-label={label}
        className={bad ? "bad sf-bad" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([id, text, disabled]) => (
          <option key={id} value={id} disabled={disabled}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
