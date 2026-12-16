import { useState } from "react";
import { runUnitAction } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { asFiles, fileName } from "./files";
import { uuid } from "../../core/uuid";

const REFUSED = ["noAudio", "noMode", "disabled"] as const;

/** «Тест»: сервер проигрывает первый файл сохранённого списка. */
export function SpeakerTest({ unit }: { unit: Unit }) {
  const t = useT();
  const problemText = useProblemText();
  const { kinds, can } = useSystem();
  const dirty = useDrafts((s) => s.drafts[unit.uid] !== undefined);
  const [busy, setBusy] = useState(false);
  if (!can("runUnitAction") || !kinds.get(unit.kind)?.actions?.some((a) => a.id === "check")) return null;
  const refusal = (e: unknown) => {
    const reason = e instanceof ApiError ? e.problem?.params?.["reason"] : undefined;
    const known = REFUSED.find((r) => r === reason);
    return known ? t(`spk.refused.${known}`) : problemText(e);
  };
  const run = async () => {
    setBusy(true);
    try {
      const answer = await runUnitAction(unit.uid, "check", { idempotencyKey: uuid() });
      const played = "result" in answer ? answer.result["file"] : undefined;
      const first = asFiles(unit.properties["audioFiles"])[0];
      const file = typeof played === "string" ? { path: played } : first;
      toast(t("spk.playing", { name: unit.name, file: file ? fileName(file) : "" }));
    } catch (e) {
      toast(refusal(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ marginBlockStart: 10 }}>
      <Button
        small
        busy={busy}
        disabled={dirty}
        title={t(dirty ? "spk.testDirty" : "spk.testHint")}
        onClick={() => void run()}
      >
        {t("periph.test")}
      </Button>
    </div>
  );
}
