import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useTimeCondition } from "../useTimeCondition";
import { useRuleWords } from "../words";
import { ruleScheme } from "./fromRule";
import { Scheme } from "./Scheme";

/** «Что сделает правило»: схема выбранного шаблона в окне «Новое правило». */
export function Preview({ content, blank }: { content: RuleContent; blank: boolean }) {
  const t = useT();
  const words = useRuleWords([content]);
  const time = useTimeCondition(words);
  return (
    <aside className="rch-prev" aria-live="polite">
      <div className="rch-prev-h">{t("rules.flow.preview")}</div>
      {blank ? (
        <p className="sub">{t("rules.flow.blank")}</p>
      ) : (
        <>
          <div className="rch">
            <Scheme items={ruleScheme(content, { t, words, time, preview: true })} />
          </div>
          <p className="sub rch-note">{t("rules.flow.pickLater")}</p>
        </>
      )}
    </aside>
  );
}
