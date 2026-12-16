import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { keysQuery } from "./data";
import { issuesOf, type Issue } from "./issues";
import type { AccessState } from "./model";
import { useAccessReference } from "./useWords";
import { useExceptions } from "./targets";

/** Проблемы черновика; from — другого состояния прав. */
export function useIssues(from?: AccessState): Issue[] {
  const { can, limits } = useSystem();
  const { state, world, myId } = useAccess();
  const { staleDays, expiringSoonDays } = useAccessReference();
  const targets = useExceptions();
  const keys = useQuery({ ...keysQuery(limits.pageMax), enabled: can("listAccessKeys") }).data?.items;
  const of = from ?? state;
  return useMemo(
    () => issuesOf(world, of, { staleDays, soonDays: expiringSoonDays, myId }, targets, keys),
    [world, of, staleDays, expiringSoonDays, myId, targets, keys],
  );
}
