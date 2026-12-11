import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
/** Шаг черновика детектора: правило детектора (прототип 153). */
export const DET_RULE = "detRule";

/** Правило детектора идёт к /rules отдельным запросом, мимо операции (прототип 153). */
export function PlanNote({ unit }: { unit: Unit }) {
  const t = useT();
  const rule = useDrafts((s) => s.steps[unit.uid]?.some((x) => x.op === DET_RULE));
  return rule ? <p className="sub">{t("det.drl.plan.note")}</p> : null;
}
