import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { keysQuery } from "./data";
import { issuesOf, type Issue } from "./issues";
import type { AccessState } from "./model";
import { useAccessReference } from "./useWords";
import { useExceptions } from "./targets";
import { useCatalogs } from "./useCatalogs";

/** Проблемы черновика; from — другого состояния прав. */
export function useIssues(from?: AccessState): Issue[] {
  const { can, limits } = useSystem();
  const { state, world, myId } = useAccess();
  const { staleDays, expiringSoonDays } = useAccessReference();
  const targets = useExceptions();
  const keys = useQuery({ ...keysQuery(limits.pageMax), enabled: can("listAccessKeys") }).data?.items;
  const of = from ?? state;
  const catalogs = useCatalogs();
  return useMemo(
    () =>
      issuesOf(world, of, { staleDays, soonDays: expiringSoonDays, myId }, targets, keys)
        // Каталогов в системе нет — и открывать нечего
        .filter((x) => catalogs || !x.node.startsWith("cat:")),
    [world, of, staleDays, expiringSoonDays, myId, targets, keys, catalogs],
  );
}
