import { workedIn, working } from "../../../core/draft/working";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { setOwnSteps, useOwnSteps } from "../../../core/draft/ownStep";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import type { CameraLine } from "../archiveCameras";
import { canMotionRule, MOTION_RULE, motionRuleStep, ownerLogin } from "../motionRule";
import { rowsOf } from "../recording";

interface Props {
  line: CameraLine;
  /** Страница таблицы: её план покажет строку правила */
  page: string;
  gap: (text: string) => ReactNode;
}
/**
 * Записи «По движению» не хватает правила. «Создать правило записи» — строка черновика камеры, как на «Архиве» её
 * карточки и в старой (lanRuleFix): с autoRules правило заводит сервер, без неё — консоль (С-4).
 */
export function MotionGap({ line: { unit, archiveId }, page, gap }: Props) {
  const t = useT();
  const system = useSystem();
  const { feature, can } = system;
  const client = useQueryClient();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const drafted = useOwnSteps(unit.uid, MOTION_RULE).length > 0;
  if (!can("listRules")) return null;
  const automatic = feature("autoRules");
  // Режим ещё не применён: правило заведут вместе с ним (сервер или motionSteps)
  const applied = rowsOf(unit.properties, unit).some((r) => r.archiveId === archiveId && r.recordMode === "motion");
  if (drafted || (!applied && (automatic || canMotionRule(system))))
    return (
      <div className="lan-why lan-why-plan">
        {t(automatic ? "acam.motion.ruleSoon" : "acam.motion.ruleConsoleSoon", { name: unit.name })}
      </div>
    );
  const offer = canMotionRule(system) && (can("createOperation") || (!automatic && !feature("ruleSteps")));
  const draftRule = async () => {
    const { at } = working.getState();
    setBusy(true);
    try {
      const login = await ownerLogin(client);
      workedIn(at, () => setOwnSteps(unit.uid, MOTION_RULE, [motionRuleStep(system, client, t, unit, login, page)]));
    } catch (e) {
      toast(problemText(e));
    }
    setBusy(false);
  };
  return (
    <>
      {gap(t("rec.motion.noRule"))}
      {offer && (
        <div className="lan-why">
          <Button small busy={busy} onClick={() => void draftRule()}>
            <Icon name="plus" size={13} /> {t("rec.motion.createRule")}
          </Button>
        </div>
      )}
    </>
  );
}
