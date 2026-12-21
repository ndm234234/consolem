import { useNav } from "../../core/nav/nav";
import { optionsOf } from "../../form/detectors/family";
import { hasWork, sameStart, useOpenDetectorWizard, useWizard, type Start } from "../../form/detectors/wizard/draft";
import type { Choice } from "../../form/detectors/wizard/plan";
import { useKindChoice } from "./kindChoice";
import { useListFolder } from "./listFolder";
import type { DetectorRow } from "./rows";
import { useDetectorKind, useDetectors } from "./useDetectors";

/** Вид мастера по детектору: ключ — как у choicesOf. null — мастер такого не создаёт. */
function choiceOf({ unit, owner }: DetectorRow): Choice | null {
  const { builtin, template, detectorKind: kind, analyticsKind } = unit.properties;
  const [prefix, code] =
    builtin === true ? ["t", template] : kind === "other" ? ["a", analyticsKind] : (["s", kind] as const);
  if (typeof code !== "string") return null;
  const option = builtin === true && owner ? optionsOf(owner).find((o) => o.template === template) : undefined;
  return { key: `${prefix}:${code}`, name: unit.name, values: {}, option: option ?? null, cameras: 0, models: [] };
}

/** «Добавить детекторы» на срезе «Детекторы»: мастер начинает с вида и папки списка. */
export function useAddDetectors() {
  const on = useNav((s) => s.place.slice) === "det";
  const { rows = [] } = useDetectors(on ? { of: "all" } : undefined);
  const kindOf = useDetectorKind();
  const chosen = useKindChoice();
  const folder = useListFolder();
  const draft = useWizard((s) => s.draft);
  const openWizard = useOpenDetectorWizard();
  const startOf = (kind: string | null): Start => {
    const own = kind === null ? [] : rows.filter((r) => kindOf(r) === kind);
    const like = own.find((r) => r.unit.properties["builtin"] !== true) ?? own[0];
    return { folder: folder?.id ?? "", choice: like ? choiceOf(like) : null };
  };
  return {
    /** Незаконченный мастер начат отсюда же */
    started: draft !== null && hasWork(draft) && sameStart(draft, startOf(chosen)),
    open: (kind: string | null = chosen) => openWizard(null, startOf(kind)),
  };
}
