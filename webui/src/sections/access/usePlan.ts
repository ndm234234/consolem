import { useMemo } from "react";
import { useAccess } from "./AccessProvider";
import { planOf } from "./plan";
import type { PlanLine } from "./words";
import { useExceptions } from "./targets";
import { useScheduleText } from "./useSchedule";
import { useWords } from "./useWords";

/** Строки плана: что запишет «Применить». */
export function usePlan(): PlanLine[] {
  const { server, state } = useAccess();
  const words = useWords();
  const sync = useScheduleText();
  const targets = useExceptions();
  return useMemo(() => {
    const names = new Map(targets?.map((x) => [x.id, x.name]));
    return planOf(server, state, { ...words, sync, place: (key) => names.get(key) ?? words.placeOf(key) });
  }, [server, state, words, sync, targets]);
}
