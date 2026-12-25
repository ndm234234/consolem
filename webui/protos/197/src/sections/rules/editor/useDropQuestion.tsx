import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";

interface Asking {
  what: "dropBranches" | "dropLate" | "dropStep" | "work.drop";
  /** Сколько вложенных пунктов пропадёт */
  n: number;
  run: () => void;
}
/** Правка уберёт вложенные пункты: сначала вопрос. Убирать нечего — правка идёт сразу. */
export function useDropQuestion() {
  const t = useT();
  const [asking, setAsking] = useState<Asking | null>(null);
  const ask = (what: Asking["what"], n: number, run: () => void) => {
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
