import { FormattedMessage } from "react-intl";
import type { MessageKey } from "../core/i18n/languages";
import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";

/** Фильтр включился сам, когда человек пришёл на страницу. */
export interface AutoFilter {
  /** Человек только что пришёл: строка вспыхивает */
  flash: boolean;
  onFlashed: () => void;
}
interface Props {
  n: number;
  total: number;
  /** Что выбрано, словами */
  what: readonly string[];
  onReset: () => void;
  /** Фильтр поставила консоль: строка называет причину */
  why?: MessageKey | undefined;
  /** Строка выделена: этот фильтр человек не ставил */
  auto?: AutoFilter | undefined;
}
/** Свёрнутый фильтр: что он оставил в списке и как его сбросить. */
export function FilterSum({ n, total, what, onReset, why = "cam.io.shown", auto }: Props) {
  const t = useT();
  return (
    <div
      className={["flt-sum", auto && "flt-sum-auto", auto?.flash && "flt-sum-flash"].filter(Boolean).join(" ")}
      {...(auto && { role: "status", onAnimationEnd: auto.onFlashed })}
    >
      {auto && <Icon name="funnel" />}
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
