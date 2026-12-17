import { useState, type ReactNode } from "react";
import { useT } from "../core/i18n/I18n";
import { SearchBox } from "./SearchBox";

interface Props {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  /** Фильтр что-то отобрал */
  on: boolean;
  /** Есть из чего выбирать: без этого воронки нет */
  has?: boolean;
  /** Фильтр; свёрнутый (folded) говорит одной строкой, что выбрано */
  panel: (folded: boolean) => ReactNode;
  /** Справа от поля */
  actions?: ReactNode;
  /** Список окна: фильтр встаёт столбцом слева от него. Без списка фильтр — блок под полем */
  children?: ReactNode;
}
/** Поиск над списком с воронкой внутри поля. Фильтр сначала свёрнут. */
export function FilterSearch({ value, placeholder, onChange, on, has = true, panel, actions, children }: Props) {
  const t = useT();
  const [asked, setOpen] = useState(false);
  const funnel = has || on ? { open: asked, on, onToggle: () => setOpen(!asked) } : undefined;
  const open = asked && funnel !== undefined;
  const side = children !== undefined;
  return (
    <div className={side ? "flt flt-win" : "flt"}>
      <div className="flt-bar">
        <SearchBox value={value} placeholder={placeholder} onChange={onChange} funnel={funnel} />
        {actions}
      </div>
      {!open && on && panel(true)}
      {open && !side && <div className="flt-block">{panel(false)}</div>}
      {side && (
        <div className="flt-area">
          {open && (
            <aside className="flt-side" aria-label={t("add.filter")}>
              {panel(false)}
            </aside>
          )}
          <div className="flt-main">{children}</div>
        </div>
      )}
    </div>
  );
}
