import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { hasWork, sameStart, useOpenDetectorWizard, useWizard, type Start } from "../../form/detectors/wizard/draft";
import { choicesOf, type Choice } from "../../form/detectors/wizard/plan";
import { detectorKind } from "../../form/detectors/wizard/usePlan";
import { asFields } from "../../form/schema";
import { useKindChoice } from "./kindChoice";
import { useListPlace } from "./listPlace";
import type { DetectorRow } from "./rows";
import { ALL, useDetectorKind, useDetectors } from "./useDetectors";

/** Вид мастера по детектору. null — мастер такого не создаёт: трекер, объект сервера. */
function useChoiceOf() {
  const system = useSystem();
  const text = useText();
  const schema = asFields(detectorKind(system)?.schema);
  const label = (field: string, code: string) => text(schema.properties?.[field]?.["x-enum-labels"]?.[code]) || code;
  return ({ unit: { properties }, owner }: DetectorRow): Choice | null => {
    const { builtin, template, detectorKind: kind, analyticsKind } = properties;
    const key =
      builtin === true
        ? `t:${String(template)}`
        : kind === "other"
          ? `a:${String(analyticsKind)}`
          : `s:${String(kind)}`;
    return choicesOf(schema, owner ? [owner] : [], label).find((c) => c.key === key) ?? null;
  };
}

/** «Добавить детекторы» на срезе «Детекторы»: мастер начинает с вида и папки списка. */
export function useAddDetectors() {
  const on = useNav((s) => s.place.slice) === "det";
  const { rows = [] } = useDetectors(on ? ALL : undefined);
  const kindOf = useDetectorKind();
  const choiceOf = useChoiceOf();
  const chosen = useKindChoice();
  const at = useListPlace();
  const here = at?.of === "folder" ? at.id : "";
  const draft = useWizard((s) => s.draft);
  const openWizard = useOpenDetectorWizard();
  const startOf = (kind: string | null, folder: string): Start => {
    const own = kind === null ? [] : rows.filter((r) => kindOf(r) === kind);
    const like = own.find((r) => r.unit.properties["builtin"] !== true) ?? own[0];
    return { folder, choice: like ? choiceOf(like) : null };
  };
  return {
    /** Незаконченный мастер начат отсюда же */
    started: draft !== null && hasWork(draft) && sameStart(draft, startOf(chosen, here)),
    /** folder — папка, для которой открывают; "" — вся система */
    open: ({ kind = chosen, folder = here }: { kind?: string | null; folder?: string } = {}) =>
      openWizard(null, startOf(kind, folder)),
  };
}
