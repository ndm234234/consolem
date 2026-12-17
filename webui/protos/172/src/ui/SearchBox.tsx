import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";
import "./filter.css";

/** Воронка внутри поля: открывает фильтр списка. */
export interface Funnel {
  open: boolean;
  /** Фильтр что-то отобрал */
  on: boolean;
  onToggle: () => void;
}
interface Props {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  funnel?: Funnel | undefined;
}
/** Поле поиска над списком: лупа, слова, «Очистить» и воронка, если у списка есть фильтр. */
export function SearchBox({ value, placeholder, onChange, funnel }: Props) {
  const t = useT();
  return (
    <div className="sq lst-sq">
      <span className="sq-lead">
        <Icon name="search" />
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
      {funnel && (
        <span className="sq-focus-wrap sq-filt-wrap">
          <button
            type="button"
            className={["sq-focus", funnel.open && "on", funnel.on && "hot"].filter(Boolean).join(" ")}
            title={t(funnel.on ? "add.filterOn" : "add.filter")}
            aria-label={t(funnel.on ? "add.filterOn" : "add.filter")}
            aria-expanded={funnel.open}
            onClick={funnel.onToggle}
          >
            <Icon name="funnel" />
          </button>
        </span>
      )}
    </div>
  );
}
