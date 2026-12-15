import { useId, useState, type ReactNode } from "react";
import { minutes, WAIT_MAX_SEC } from "./launch";

interface Props {
  label: ReactNode;
  /** Секунды; null — не задано */
  value: number | null;
  placeholder: string;
  disabled?: boolean;
  error?: string | undefined;
  onChange: (sec: number | null) => void;
}
/** Срок: человек вводит минуты, сервер хранит секунды. */
export function MinutesField({ label, value, placeholder, disabled, error, onChange }: Props) {
  const id = useId();
  // Пока набирают, в поле то, что набрали: «1.» и «0» — ещё не число минут
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        min={1}
        max={WAIT_MAX_SEC / 60}
        step="any"
        disabled={disabled}
        aria-invalid={error !== undefined || undefined}
        className={error === undefined ? undefined : "bad sf-bad"}
        value={typed ?? (value === null ? "" : minutes(value))}
        placeholder={placeholder}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          const sec = Math.round(Number(e.target.value) * 60);
          onChange(sec > 0 ? Math.min(WAIT_MAX_SEC, sec) : null);
        }}
      />
      {error !== undefined && (
        <div className="fld-err" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
