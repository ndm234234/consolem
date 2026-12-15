import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import type { Change } from "../changes";
import { ChangeTable } from "../ChangeTable";
import { Warn } from "../editor/PlanDialog";

interface Props {
  name: string;
  changes: readonly Change[];
  /** Чего не хватает: с этим не применить */
  blocks: readonly string[];
  /** Что будет после «Применить» */
  note: string;
  onClose: () => void;
  onApply: () => Promise<void>;
}
/** План нового задания. */
export function TaskPlan({ name, changes, blocks, note, onClose, onApply }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const n = changes.length;
  const apply = async () => {
    setBusy(true);
    await onApply();
    setBusy(false);
  };
  return (
    <Dialog
      wide
      title={t("rules.plan", { name, n })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.back")}</Button>
          <Button primary busy={busy} disabled={blocks.length > 0} onClick={() => void apply()}>
            {t("rules.apply", { n })}
          </Button>
        </>
      }
    >
      <ChangeTable changes={changes} before={t("rules.plan.was")} after={t("rules.plan.now")} />
      {blocks.map((x) => (
        <Warn key={x} text={x} />
      ))}
      <p className="sub" style={{ marginBlock: "10px 0" }}>
        {note}
      </p>
    </Dialog>
  );
}
