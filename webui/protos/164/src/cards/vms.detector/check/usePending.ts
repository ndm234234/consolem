import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { changesOf, draftedOf, isPipeEdit, pipelineOf } from "../../../form/detectors/pipeline/pipeline";
import type { Subs } from "../useDetector";
import { LOOKS } from "./useCheck";

export interface Pending {
  /** Неприменённые изменения, которые войдут в проверку: показ и имя на сработки не влияют */
  own: number;
  /** Есть неприменённые изменения поддетекторов: в проверку они не войдут */
  subs: boolean;
}
export function usePending(unit: Unit, { subs }: Subs): Pending {
  const t = useT();
  // Условия поиска — одна или несколько правок черновика, а человек изменил поля: считаем их, как план
  const own = useDrafts((s) => {
    const edits = s.drafts[unit.uid]?.edits ?? [];
    const { properties } = unit;
    const conditions = changesOf(pipelineOf(properties["pipeline"]), pipelineOf(draftedOf(properties, edits)), t);
    const others = edits.filter((e) => e.path[0] === "properties" && !LOOKS.has(e.path[1] ?? "") && !isPipeEdit(e));
    return others.length + conditions.length;
  });
  const ids = subs.map((s) => s.id);
  const edited = useDrafts(
    (s) =>
      ids.some((id) => (s.drafts[id]?.edits.length ?? 0) > 0) ||
      (s.steps[unit.uid] ?? []).some(({ item }) => item.createUnit !== undefined || item.delete),
  );
  return { own, subs: edited };
}
