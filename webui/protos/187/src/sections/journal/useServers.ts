import { useQuery } from "@tanstack/react-query";
import { useDomains } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasProfile } from "../../core/kinds/system";
import { unitsQuery } from "../../core/units/lists";
import type { Place } from "./conditions";

interface NamedPlace extends Place {
  name: string;
}
/** Домены и серверы в них: сначала домен, под ним его серверы. */
export function useServers(): NamedPlace[] {
  const { kinds } = useSystem();
  const domains = useDomains().data ?? [];
  const servers =
    useQuery({ ...unitsQuery({ implements: "vms.server/1" }), enabled: hasProfile(kinds, "vms.server/1") }).data ?? [];
  const known = new Set(domains.map((d) => d.uid));
  const place = (by: Place["by"]) => (u: { uid: string; name: string }) => ({ by, id: u.uid, name: u.name });
  return [
    ...domains.flatMap((d) => [
      place("domainId")(d),
      ...servers.filter((s) => s.domainId === d.uid).map(place("serverId")),
    ]),
    ...servers.filter((s) => !s.domainId || !known.has(s.domainId)).map(place("serverId")),
  ];
}
