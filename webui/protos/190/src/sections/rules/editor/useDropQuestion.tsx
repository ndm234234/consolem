import { useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { nestedCount } from "../model";

interface Asking {
  what: "dropBranches" | "dropStep";
  n: number;
  run: () => void;
}
/** Шаг с ветками убирают или меняют с вопросом: вместе с ним пропадёт вложенное. */
export function useDropQuestion() {
  const t = useT();
  const [asking, setAsking] = useState<Asking | null>(null);
  const ask = (what: Asking["what"], step: RuleStep, run: () => void) => {
    const n = nestedCount(step);
    if (n) setAsking({ what, n, run });
    else run();
  };
  const question = asking && (
    <Confirm
      title={t(`rules.${asking.what}`)}
      action={t("rules.remove")}
      cancel={t("common.cancel")}
      onConfirm={asking.run}
      onClose={() => setAsking(null)}
    >
      <p>{t(`rules.${asking.what}.text`, { n: asking.n })}</p>
      <p className="sub">{t("rules.undo.can")}</p>
    </Confirm>
  );
  return { ask, question };
}
