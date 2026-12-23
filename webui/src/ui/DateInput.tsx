import { useState, type InputHTMLAttributes } from "react";
import { wholeYear } from "../core/zone";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "onBlur"> {
  type?: "date" | "datetime-local";
  value: string;
  /** Целая дата или пустая строка */
  onChange: (text: string) => void;
}
/** Дата, которую правят на месте. Год пишут по цифре: недописанная дата остаётся в поле, наружу идёт только целая.
 * Ушли из поля, не дописав, — в нём снова прежняя. */
export function DateInput({ type = "date", value, onChange, ...rest }: Props) {
  const [half, setHalf] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type={type}
      value={half ?? value}
      onChange={(e) => {
        const text = e.target.value;
        const whole = !text || wholeYear(text);
        setHalf(whole ? null : text);
        if (whole) onChange(text);
      }}
      onBlur={() => setHalf(null)}
    />
  );
}
