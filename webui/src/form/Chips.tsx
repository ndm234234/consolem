import { useT } from "../core/i18n/I18n";

interface Props {
  label: string;
  options: readonly { id: string; label: string }[];
  value: readonly string[];
  disabled?: boolean;
  onChange: (value: string[]) => void;
}
/** Несколько значений из короткого списка. Выбранное, которого в списке нет, тоже видно. */
export function Chips({ label, options, value, disabled = false, onChange }: Props) {
  const t = useT();
  const all = [...options, ...value.filter((v) => !options.some((o) => o.id === v)).map((id) => ({ id, label: id }))];
  return (
    <div role="group" aria-label={label} className="pf-chips">
      {all.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            className={on ? "pf-chip on" : "pf-chip"}
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}
          >
            {o.label}
          </button>
        );
      })}
      {!all.length && <span className="sub">{t("common.notSet")}</span>}
    </div>
  );
}
