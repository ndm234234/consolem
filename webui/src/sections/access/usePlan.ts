import { useCallback, useMemo } from "react";
import { useAccess } from "./AccessProvider";
import type { AccessState } from "./model";
import { planOf } from "./plan";
import type { PlanLine } from "./words";
import { useExceptions } from "./targets";
import { useScheduleText } from "./useSchedule";
import { useWords } from "./useWords";

/** Строки плана до любого состояния прав. */
export function usePlanTo(): (to: AccessState) => PlanLine[] {
  const { server } = useAccess();
  const words = useWords();
  const sync = useScheduleText();
  const targets = useExceptions();
  return useCallback(
    (to) => {
      const names = new Map(targets?.map((x) => [x.id, x.name]));
      return planOf(server, to, { ...words, sync, place: (key) => names.get(key) ?? words.placeOf(key) });
    },
    [server, words, sync, targets],
  );
}
/** Строки плана: что запишет «Применить». */
export function usePlan(): PlanLine[] {
  const { state } = useAccess();
  const planTo = usePlanTo();
  return useMemo(() => planTo(state), [planTo, state]);
}
