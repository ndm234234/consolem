import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useSystem } from "../core/kinds/SystemProvider";
import { hasProfile } from "../core/kinds/system";
import { kindsOfView, unitsQuery } from "../core/units/lists";
import { isAllocated } from "./servers/useServerMove";

interface Summary {
  total: number;
  offline: number;
  silent: number;
  at: string;
  unread?: number;
}
export const summaryOf = (domain: Unit) => domain.status?.observed?.["stateSummary"] as Summary | undefined;

/** Что в домене: серверы, папки, хранилища, службы. undefined — ещё не прочитано. */
export function useDomainFacts(domainId: string) {
  const system = useSystem();
  const has = (profile: string) => hasProfile(system.kinds, profile);
  const hasVmsServer = has("vms.server/1");
  const hasPlatformServer = !hasVmsServer && system.kinds.has("platform.server");
  const servers = useQuery({
    ...(hasVmsServer
      ? unitsQuery({ implements: "vms.server/1", domainId })
      : unitsQuery({ kind: "platform.server", domainId })),
    enabled: hasVmsServer || hasPlatformServer,
  }).data;
  const archives = useQuery({
    ...unitsQuery({ implements: "vms.archive/1", domainId }),
    enabled: has("vms.archive/1"),
  }).data;
  const services = useQuery(unitsQuery({ kind: kindsOfView(system, "sys"), domainId })).data;
  const places = new Set(servers?.map((s) => s.uid));
  return {
    servers: servers?.filter(isAllocated),
    unallocated: servers?.filter((s) => !isAllocated(s)),
    storages: archives?.filter((a) => a.parentId === null),
    folders: useQuery({ ...unitsQuery({ implements: "core.folder/1", domainId }), enabled: has("core.folder/1") }).data,
    services: services?.filter((x) => x.parentId !== null && places.has(x.parentId)),
  };
}
