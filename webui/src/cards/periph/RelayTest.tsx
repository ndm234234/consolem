import { useState } from "react";
import { runUnitAction } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { uuid } from "../../core/uuid";

const PULSE_MS = 1000;

/** «Тест»: выход на секунду уходит из нормального состояния. */
export function RelayTest({ unit }: { unit: Unit }) {
  const t = useT();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const { enabled, norm } = unit.properties;
  const why = unit.status?.link === "offline" ? "periph.offline" : enabled === false ? "periph.off" : null;
  const run = async () => {
    setBusy(true);
    try {
      await runUnitAction(unit.uid, "output", {
        params: { state: norm !== "closed", pulseMs: PULSE_MS },
        idempotencyKey: uuid(),
      });
      toast(t("periph.tested", { name: unit.name }));
    } catch (e) {
      toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ marginBlockStart: 10 }}>
      <Button small busy={busy} disabled={why !== null} title={t(why ?? "periph.testHint")} onClick={() => void run()}>
        {t("periph.test")}
      </Button>
    </div>
  );
}
