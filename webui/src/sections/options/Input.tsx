import { useRef, type InputHTMLAttributes } from "react";

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  /** Прежняя правка поля ещё идёт: value — то, что было до неё */
  saving?: boolean;
  /** back — вернуть прежнее значение в поле */
  onDone: (value: string, back: () => void) => void;
}
/** Значение уходит, когда из поля ушли или нажали Enter. */
export function Input({ value, saving = false, onDone, ...rest }: InputProps) {
  const start = useRef(value);
  return (
    <input
      key={value}
      type="text"
      {...rest}
      defaultValue={value}
      onFocus={(e) => {
        start.current = e.currentTarget.value;
      }}
      onBlur={(e) => {
        const field = e.currentTarget;
        // Вернули прежнее, пока новое ещё пишется, — это тоже правка
        if (field.value !== value || (saving && field.value !== start.current))
          onDone(field.value, () => {
            field.value = value;
          });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
