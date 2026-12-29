import { useRef } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Chips } from "../../../form/Chips";
import { Icon } from "../../../ui/Icon";

/** Столько категорий видно сразу. Больше — список: с восьми пунктов он открывается с поиском */
const CHIPS = 7;

interface Props {
  options: readonly { id: string; label: string }[];
  value: readonly string[];
  onChange: (value: string[]) => void;
}
/** Категории новой закладки: одна или несколько. */
export function CategoryPick({ options, value, onChange }: Props) {
  const t = useT();
  const list = useRef<HTMLSelectElement>(null);
  if (options.length <= CHIPS)
    return <Chips label={t("marks.categories")} options={options} value={value} onChange={onChange} />;
  return (
    <div className="pf-chips">
      {options
        .filter((o) => value.includes(o.id))
        .map((o) => {
          const drop = t("marks.drop", { x: o.label });
          return (
            <button
              key={o.id}
              type="button"
              className="pf-chip on"
              title={drop}
              aria-label={drop}
              onClick={() => {
                onChange(value.filter((id) => id !== o.id));
                // Кнопка исчезает: фокус — на список, где выбирают снова
                list.current?.focus();
              }}
            >
              {o.label}
              <Icon name="x" size={14} />
            </button>
          );
        })}
      <select
        ref={list}
        data-finder=""
        aria-label={t("marks.categories")}
        value=""
        onChange={(e) => onChange([...value, e.target.value])}
      >
        <option value="">{t("marks.pick")}</option>
        {options
          .filter((o) => !value.includes(o.id))
          .map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
      </select>
    </div>
  );
}
