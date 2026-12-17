import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import "../../ui/filter.css";

interface Props {
  value: string;
  placeholder: string;
  title?: string;
  onChange: (value: string) => void;
  /** Сколько отмечено и видны ли только они */
  marked: number;
  only: boolean;
  onOnly: (only: boolean) => void;
  /** Подписи прицела: показать все, показать отмеченные */
  all: string;
  some: string;
  /** Воронка */
  children: ReactNode;
}
/** Поиск в списке мастера: рядом — «только отмеченные» и воронка. */
export function FindBox({ value, placeholder, title, onChange, marked, only, onOnly, all, some, children }: Props) {
  const t = useT();
  const on = only && marked > 0;
  return (
    <div className="dev-sq-wrap">
      <div className="sq">
        <span className="sq-lead" aria-hidden>
          <Icon name="search" />
        </span>
        <input
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          title={title}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className={value.trim() ? "sq-clear" : "sq-clear hide"}
          title={t("common.clear")}
          aria-label={t("common.clear")}
          onClick={() => onChange("")}
        >
          <Icon name="x" />
        </button>
        <span className={marked ? "sq-focus-wrap" : "sq-focus-wrap is-reserved"}>
          <button
            type="button"
            className={on ? "sq-focus on" : "sq-focus"}
            title={on ? all : some}
            aria-label={on ? all : some}
            aria-pressed={on}
            disabled={!marked}
            onClick={() => onOnly(!on)}
          >
            <Icon name="crosshair" size={16} />
          </button>
        </span>
        <span className="sq-focus-wrap sq-filt-wrap">{children}</span>
      </div>
    </div>
  );
}
