import type { KeyboardEvent, ReactNode } from "react";

interface SegmentProps<T extends string> {
  label: string;
  className?: string;
  options: readonly { id: T; label: ReactNode; title?: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
/** Переключатель: одно из нескольких; стрелки меняют выбор. */
export function Segment<T extends string>(props: SegmentProps<T>) {
  const { label, className, options, value, disabled = false, onChange } = props;
  // Значение, которого система не объявила: не выбрана ни одна кнопка, но Tab приводит к первой
  const chosen = options.findIndex((o) => o.id === value);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const next = (chosen + step + options.length) % options.length;
    const button = e.currentTarget.children[next];
    if (options[next]) onChange(options[next].id);
    if (button instanceof HTMLElement) button.focus();
  };
  return (
    <div
      className={["rl-seg", className].filter(Boolean).join(" ")}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
    >
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={i === Math.max(chosen, 0) ? 0 : -1}
          className={o.id === value ? "on" : undefined}
          title={o.title}
          disabled={disabled}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
