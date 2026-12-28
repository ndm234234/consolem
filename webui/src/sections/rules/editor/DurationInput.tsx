import { useId, useState, type KeyboardEvent } from "react";
import { useT } from "../../../core/i18n/I18n";
import { hms, parseHms } from "../../../form/rules/interval";
import "./waits.css";

interface Props {
  label: string;
  /** Подпись видна слева; без неё её читает только экранный диктор */
  shown?: boolean;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (sec: number) => void;
}
const UNITS = [1, 60, 3600] as const;
/**
 * Время «ЧЧ:ММ:СС». Набирают как удобно: «90», «1:30» и «00:01:30» — одно и то же; после выхода из поля вид полный.
 * Стрелки вверх и вниз меняют ту часть, где стоит курсор.
 */
export function DurationInput({ label, shown = false, value, min, max, disabled = false, onChange }: Props) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const bad = !disabled && (value < min || value > max || (typed !== null && parseHms(typed) === null));
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") setTyped(null);
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const box = e.currentTarget;
    const end = box.value.length - (box.selectionStart ?? box.value.length);
    const unit = UNITS[box.value.slice(box.value.length - end).split(":").length - 1] ?? 3600;
    setTyped(null);
    onChange(Math.min(max, Math.max(min, value + (e.key === "ArrowUp" ? unit : -unit))));
    // Поле получило новый текст: курсор — на прежнее место, считая с конца
    requestAnimationFrame(() => box.setSelectionRange(box.value.length - end, box.value.length - end));
  };
  return (
    <span className="wt-time">
      {shown && <label htmlFor={id}>{label}</label>}
      <input
        id={id}
        type="text"
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={hms(value)}
        autoComplete="off"
        spellCheck={false}
        aria-label={shown ? undefined : label}
        aria-describedby={`${id}u`}
        aria-invalid={bad || undefined}
        className={bad ? "bad" : undefined}
        disabled={disabled}
        value={typed ?? hms(value)}
        onBlur={() => setTyped(null)}
        onKeyDown={onKey}
        onChange={(e) => {
          setTyped(e.target.value);
          const sec = parseHms(e.target.value);
          if (sec !== null && sec !== value) onChange(sec);
        }}
      />
      <span className="sub" id={`${id}u`}>
        {t("rules.hms")}
      </span>
    </span>
  );
}
