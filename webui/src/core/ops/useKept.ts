import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useSystem } from "../kinds/SystemProvider";
import { unitsByIds } from "../units/lists";
import { useWatchRows } from "../units/Live";
import { settleKept, waitingOf } from "./kept";
import { queue, useQueue } from "./queue";

/** Принятые шаги последней операции: ждём, когда сервер их применит, и отчёт узнаёт об этом. */
export function useKept() {
  const client = useQueryClient();
  const { limits } = useSystem();
  const job = useQueue((s) => s.job);
  const uids = useMemo(() => waitingOf(job), [job]);
  useWatchRows(uids);
  const units = useQuery({
    queryKey: ["units", "kept", uids],
    enabled: uids.length > 0,
    staleTime: 0,
    queryFn: () => unitsByIds(uids, limits.idsMax),
  }).data;
  useEffect(() => {
    // Списки — один раз, когда ждать больше нечего: найденное поиском поток не обновляет
    if (!units || !settleKept(units) || waitingOf(queue.getState().job).length) return;
    for (const key of ["units", "tree"]) void client.invalidateQueries({ queryKey: [key] });
  }, [client, units, job]);
}
