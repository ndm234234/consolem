import type { ReactNode } from "react";

export const DASH = <span className="lan-na">—</span>;

/** Ячейка с полями: щелчок мимо поля камеру не открывает. */
export function Own({ className, rows, children }: { className?: string; rows?: number; children: ReactNode }) {
  return (
    <td className={className} rowSpan={rows} onClick={(e) => e.stopPropagation()}>
      {children}
    </td>
  );
}

interface NumberProps {
  label: string;
  value: number | undefined;
  placeholder: number;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}
export function NumberCell({ label, value, placeholder, disabled, onChange }: NumberProps) {
  return (
    <input
      type="number"
      className="lan-cell-in lan-cell-num"
      min={0}
      step={1}
      aria-label={label}
      value={value ?? ""}
      placeholder={String(placeholder)}
      disabled={disabled}
      onChange={({ target: { value: text } }) => onChange(text === "" ? undefined : Math.max(0, Math.round(+text)))}
    />
  );
}
