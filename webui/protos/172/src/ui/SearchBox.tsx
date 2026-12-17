import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";

/** Поле поиска над списком. */
export function SearchBox({
  value,
  placeholder,
  filter = false,
  onChange,
}: {
  value: string;
  placeholder: string;
  /** Над большой таблицей: отбор её строк */
  filter?: boolean;
  onChange: (value: string) => void;
}) {
  const t = useT();
  return (
    <div className={filter ? "sq lan-sq" : "sq lst-sq"}>
      <span className="sq-lead">
        <Icon name={filter ? "funnel" : "search"} />
      </span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="sq-clear" aria-label={t("common.clear")} onClick={() => onChange("")}>
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}
