import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ApiError, isKept } from "../api/problem";
import { hush, queue } from "../ops/queue";
import { useWatchRows } from "../units/Live";
import { unitQuery } from "../units/queries";
import { forgetAccepted, settleAccepted, useDrafts } from "./drafts";

/** Объекты, чьи принятые правки сервер ещё не применил: ждём их, даже когда карточка закрыта. */
export function useAccepted() {
  const client = useQueryClient();
  const accepted = useDrafts((s) => s.accepted);
  const uids = Object.keys(accepted);
  useWatchRows(uids);
  const reads = useQueries({
    queries: uids.map(unitQuery),
    combine: (all) => all.map(({ data, error }) => ({ data, error })),
  });
  useEffect(() => {
    for (const [i, { data, error }] of reads.entries()) {
      const uid = uids[i];
      // Объекта больше нет: ждать нечего
      if (uid !== undefined && error instanceof ApiError && error.status === 404) forgetAccepted(uid);
      if (!data || !settleAccepted(data)) continue;
      // Списки и дерево — как в конце обычной операции: найденное поиском поток не обновляет
      for (const key of ["units", "tree"]) void client.invalidateQueries({ queryKey: [key] });
      // Применилось: отказ второй правке, которая этого не дождалась, на карточке больше не нужен
      const job = queue.getState().job;
      const failed = (job?.operation.items ?? []).filter((x) => x.targetId === data.uid && x.state === "fail");
      if (failed.length && failed.every((x) => isKept(x) || x.code === "VERSION_MISMATCH")) hush(data.uid);
    }
  });
}
