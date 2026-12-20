import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import type { Found } from "./chat";
import { MarkdownText } from "./MarkdownText";
import { totalOf } from "./useArrive";

/** Что отобрал ассистент: само отобранное — в дереве. */
export function FoundEntry({ found }: { found: Found }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const action = [...kinds.values()].flatMap((k) => k.actions ?? []).find((a) => a.id === found.action);
  const total = totalOf(found);
  const shown = found.ids?.length ?? total;
  return (
    <div>
      <div className="asst-note">{t("asst.found.note")}</div>
      {found.text && (
        <div className="asst-msg">
          <MarkdownText text={found.text} />
        </div>
      )}
      <div className="asst-line">
        {t(found.filter ? "asst.found.filter" : "asst.found.count", {
          n: shown,
          total,
          more: shown < total ? "yes" : "no",
        })}
      </div>
      {found.action && (
        <div className="asst-line">{t("asst.found.action", { name: text(action?.label) || found.action })}</div>
      )}
      {found.conditions.length > 0 && <div className="asst-line">{found.conditions.join(" · ")}</div>}
    </div>
  );
}
