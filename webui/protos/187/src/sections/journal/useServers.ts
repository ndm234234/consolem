import { useQuery } from "@tanstack/react-query";
import { useDomains } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasProfile } from "../../core/kinds/system";
import { unitsQuery } from "../../core/units/lists";

export interface Place {
  uid: string;
  name: string;
  domain: boolean;
}
/** Домены и серверы в них: сначала домен, под ним его серверы. */
export function useServers(): Place[] {
  const { kinds } = useSystem();
  const domains = useDomains().data ?? [];
  const servers =
    useQuery({ ...unitsQuery({ implements: "vms.server/1" }), enabled: hasProfile(kinds, "vms.server/1") }).data ?? [];
  const known = new Set(domains.map((d) => d.uid));
  return [
    ...domains.flatMap((d) => [
      { uid: d.uid, name: d.name, domain: true },
      ...servers.filter((s) => s.domainId === d.uid).map((s) => ({ uid: s.uid, name: s.name, domain: false })),
    ]),
    ...servers
      .filter((s) => !s.domainId || !known.has(s.domainId))
      .map((s) => ({ uid: s.uid, name: s.name, domain: false })),
  ];
}
