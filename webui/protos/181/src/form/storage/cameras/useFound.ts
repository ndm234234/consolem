import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import type { DiscoveryCandidate, Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { fromCandidate, isCamera, newDevice, type Device } from "../../add/device";
import { useAdd, wizard } from "../../add/store";
import { useDiscovery } from "../../add/useDiscovery";
import { useFacts } from "../../add/useFacts";
import { usePush } from "../../add/usePush";
import { takesNew } from "../archive";
import { isFailover } from "../failover";
import { str } from "../volume";

const NONE: DiscoveryCandidate[] = [];

/** Найденное в сети домена, чего ещё нет в системе: будущие камеры хранилища. */
export function useFound(archive: Unit, domainId: string) {
  const system = useSystem();
  const search = useDiscovery(domainId, {});
  const facts = useFacts(domainId);
  const push = usePush();
  const { edits, rows: plan } = useAdd((s) => s);
  const all = search.data?.candidates ?? NONE;
  const known = useKnown(all);
  const list = known ? all.filter((c) => !known.has(c.id)) : NONE;
  const serverOf = (c: DiscoveryCandidate) => archive.parentId ?? c.serverId ?? facts.firstServer;
  const deviceOf = (c: DiscoveryCandidate): Device =>
    newDevice({
      ...fromCandidate(c),
      name: c.name,
      record: "always",
      ...edits[c.id],
      archive: isCamera(system, c.type) ? archive.uid : "",
    });
  return {
    list,
    facts,
    serverOf,
    deviceOf,
    busy: search.busy,
    progress: search.data?.progress ?? 0,
    error: search.error,
    again: search.start,
    /** Почему сюда нельзя ничего добавить; null — можно */
    closed: takesNew(archive)
      ? null
      : isFailover(archive)
        ? ("arc.failover.noCameras" as const)
        : ("arc.closed" as const),
    canPut: (c: DiscoveryCandidate) =>
      takesNew(archive) && !!c.vendor && c.support !== "bad" && !plan.some((r) => r.candidateId === c.id),
    edit: (id: string, device: Device) => wizard.setState((s) => ({ edits: { ...s.edits, [id]: device } })),
    put: (some: readonly DiscoveryCandidate[]) =>
      push(
        some.map((c) => ({
          source: "net",
          device: deviceOf(c),
          serverId: serverOf(c),
          domainId,
          candidateId: c.id,
        })),
      ),
  };
}
export type Found = ReturnType<typeof useFound>;

/** Что из найденного уже заведено: тот же IP или MAC, пусть и на другом сервере. */
function useKnown(list: readonly DiscoveryCandidate[]): ReadonlySet<string> | undefined {
  const key = list.map((c) => `${c.id} ${c.ip} ${c.mac}`);
  return useQuery({
    queryKey: ["units", "known", key],
    enabled: list.length > 0,
    queryFn: async () => {
      const has = async (field: "ip" | "mac", value: string) => {
        if (!value) return false;
        const { items } = await listUnits({ q: value, fields: field, limit: 50 });
        return items.some((u) => str(u.properties[field]).toLowerCase() === value.toLowerCase());
      };
      const ids = await Promise.all(
        list.map(async (c) => ((await has("ip", c.ip)) || (await has("mac", c.mac)) ? c.id : "")),
      );
      return new Set(ids);
    },
  }).data;
}
