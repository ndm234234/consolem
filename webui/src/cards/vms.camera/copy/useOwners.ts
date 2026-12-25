import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { System } from "../../../core/kinds/system";
import { useMovedFolders, withParents } from "../../../core/units/folderParents";
import { unitsByIds, unitsQuery } from "../../../core/units/lists";

const isDevice = (system: System, { kind }: Unit) =>
  isOf(system, kind, "vms.camera/1") || isOf(system, kind, "vms.acs/1") || kind === "ipsrv";

const above = ({ parentId, properties: { serverId } }: Unit) =>
  [parentId, serverId].filter((x): x is string => typeof x === "string" && x !== "");

/** Где стоят объекты списка: устройство, в котором они находятся, и сервер. */
export function useOwners(list: readonly Unit[]) {
  const system = useSystem();
  const first = [...new Set(list.flatMap(above))].sort();
  const { data } = useQuery({
    queryKey: ["units", "owners", first],
    enabled: first.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const found = new Map<string, Unit>();
      let next = first;
      while (next.length) {
        const part = await unitsByIds(next, system.limits.idsMax);
        for (const u of part) found.set(u.uid, u);
        next = [...new Set(part.flatMap(above))].filter((uid) => !found.has(uid));
      }
      return found;
    },
  });
  const deviceOf = (unit: Unit): Unit | undefined => {
    const seen = new Set<string>();
    for (let up = data?.get(unit.parentId ?? ""); up && !seen.has(up.uid); up = data?.get(up.parentId ?? "")) {
      seen.add(up.uid);
      if (isDevice(system, up)) return up;
    }
    return undefined;
  };
  const serverOf = (unit: Unit): Unit | undefined => {
    const seen = new Set<string>();
    for (let at: Unit | undefined = unit; at && !seen.has(at.uid); at = data?.get(at.parentId ?? "")) {
      seen.add(at.uid);
      if (isOf(system, at.kind, "vms.server/1")) return at;
      const { serverId } = at.properties;
      const own = typeof serverId === "string" ? data?.get(serverId) : undefined;
      if (own) return own;
    }
    return undefined;
  };
  return { deviceOf, serverOf };
}

/** Полное имя папки по uid: «Этаж 1 / Холл». */
export function useFolderNames(): (uid: string) => string {
  const { data = [] } = useQuery(unitsQuery({ implements: "core.folder/1" }));
  const moved = useMovedFolders();
  const all = new Map(withParents(data, moved).map((u) => [u.uid, u]));
  return (uid) => {
    const names: string[] = [];
    for (let at = all.get(uid); at && names.length < 50; at = all.get(at.parentId ?? "")) names.unshift(at.name);
    return names.join(" / ");
  };
}
