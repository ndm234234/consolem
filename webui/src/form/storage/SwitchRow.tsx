import { Children, useId, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Switch } from "../Field";

interface Props {
  label: MessageKey;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field?: string | undefined;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}
export function SwitchRow({ label, field, on, disabled = false, onChange }: Props) {
  const t = useT();
  const id = useId();
  return (
    <div className="ln ln-sw" data-field={field}>
      <div id={id}>{t(label)}</div>
      <Switch on={on} labelId={id} disabled={disabled} onChange={() => onChange(!on)} />
    </div>
  );
}

/** Переключатели друг под другом: двое и больше стоят колонкой. */
export function SwitchRows({ children }: { children: ReactNode }) {
  return Children.toArray(children).length > 1 ? <div className="sw-grp">{children}</div> : children;
}
