import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import type { Subs } from "../useDetector";
import { LOOKS } from "./useCheck";

export interface Pending {
  /** Неприменённые изменения, которые войдут в проверку: показ и имя на сработки не влияют */
  own: number;
  /** Есть неприменённые изменения поддетекторов: в проверку они не войдут */
  subs: boolean;
}
export function usePending(unit: Unit, { subs }: Subs): Pending {
  const own = useDrafts(
    (s) =>
      (s.drafts[unit.uid]?.edits ?? []).filter(({ path }) => path[0] === "properties" && !LOOKS.has(path[1] ?? ""))
        .length,
  );
  const ids = subs.map((s) => s.id);
  const edited = useDrafts(
    (s) =>
      ids.some((id) => (s.drafts[id]?.edits.length ?? 0) > 0) ||
      (s.steps[unit.uid] ?? []).some(({ item }) => item.createUnit !== undefined || item.delete),
  );
  return { own, subs: edited };
}
