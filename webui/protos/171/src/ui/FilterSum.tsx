import { FormattedMessage } from "react-intl";
import type { MessageKey } from "../core/i18n/languages";
import { useT } from "../core/i18n/I18n";

interface Props {
  n: number;
  total: number;
  /** Что выбрано, словами */
  what: readonly string[];
  onReset: () => void;
  /** Фильтр поставила консоль: строка называет причину */
  why?: MessageKey | undefined;
}
/** Свёрнутый фильтр: что он оставил в списке и как его сбросить. */
export function FilterSum({ n, total, what, onReset, why = "cam.io.shown" }: Props) {
  const t = useT();
  return (
    <div className="flt-sum">
      <span>
        <FormattedMessage
          id={what.length ? why : "contents.shown"}
          values={{ n, total, what: what.join(" · "), b: (x) => <b>{x}</b> }}
        />
      </span>
      <button
        type="button"
        className="lk lk-act"
        onClick={(e) => {
          // Строка исчезнет: фокус — в поле поиска над ней
          const bar = e.currentTarget.closest(".flt, .dev-toolbar");
          bar?.querySelector<HTMLElement>("input:not([type=checkbox])")?.focus();
          onReset();
        }}
      >
        {t("access.resetFilter")}
      </button>
    </div>
  );
}
