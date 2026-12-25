import { useId, type ReactNode } from "react";

interface Props {
  label: string;
  className?: string;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  /** Поле с этим id */
  children: (id: string) => ReactNode;
}
/** Подпись над полем. */
export function Labelled({ label, className, field, children }: Props) {
  const id = useId();
  return (
    <div className={className} data-field={field}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}
