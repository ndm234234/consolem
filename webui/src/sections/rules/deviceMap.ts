import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listUnits } from "../../core/api/gen/contract";
import type { ListUnitsParams, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages } from "../../core/units/queries";
import { ptzOnly, realKinds } from "./kindMarks";

interface Read {
  domains: Unit[];
  servers: Unit[];
  folders: Unit[];
  devices: Unit[];
  /** Всё прочитанное и предки устройств */
  byId: ReadonlyMap<string, Unit>;
}
const all = (params: ListUnitsParams) => allPages((page) => listUnits({ ...params, limit: 1000, ...page }));

async function readDevices(kinds: readonly string[], idsMax: number): Promise<Read> {
  const [domains, allServers, folders, devices] = await Promise.all([
    all({ implements: "core.domain/1" }),
    all({ implements: "vms.server/1" }),
    all({ implements: "core.folder/1" }),
    kinds.length ? all({ kind: kinds.join() }) : [],
  ]);
  // Сервер, который ещё не ввели в работу, — не область
  const servers = allServers.filter((s) => s.properties["allocated"] !== false);
  const byId = new Map([...domains, ...servers, ...folders, ...devices].map((u) => [u.uid, u]));
  let missing = parentsOf(devices, byId);
  while (missing.length) {
    const parents: Unit[] = [];
    for (let i = 0; i < missing.length; i += idsMax)
      parents.push(...(await listUnits({ ids: missing.slice(i, i + idsMax).join(), limit: idsMax })).items);
    for (const u of parents) byId.set(u.uid, u);
    missing = parentsOf(parents, byId);
  }
  return { domains, servers, folders, devices, byId };
}
const parentsOf = (units: readonly Unit[], known: ReadonlyMap<string, Unit>) => [
  ...new Set(units.flatMap((u) => (u.parentId !== null && !known.has(u.parentId) ? [u.parentId] : []))),
];

/** Хранилище: вид archive или семейство archive.* (код области archive в контракте) */
export const isArchive = (u: Pick<Unit, "kind">) => u.kind === "archive" || u.kind.startsWith("archive.");

export type DeviceState = "run" | "offline" | "off";

/**
 * Устройства пункта правила и где они стоят: сервер, папка, домен.
 * Метка «@ptz» в видах — только поворотные камеры: событие PTZ у неповоротной не бывает (kindMarks.ts).
 */
export function useDevices(marked: readonly string[]) {
  const { limits } = useSystem();
  const kinds = realKinds(marked);
  const ptz = ptzOnly(marked);
  const { data } = useQuery({
    queryKey: ["units", "ruleDevices", kinds],
    queryFn: () => readDevices(kinds, limits.idsMax),
    staleTime: 60_000,
  });
  return useMemo(() => {
    if (!data) return null;
    return places(ptz ? { ...data, devices: data.devices.filter((u) => u.properties["ptz"] === true) } : data);
  }, [data, ptz]);
}
export type Devices = NonNullable<ReturnType<typeof useDevices>>;

function places(read: Read) {
  const { byId } = read;
  const isServer = new Set(read.servers.map((s) => s.uid));
  const isFolder = new Set(read.folders.map((f) => f.uid));
  /** Объект и его предки снизу вверх */
  const chain = (u: Unit): Unit[] => {
    const out = [u];
    for (let up = u.parentId; up !== null;) {
      const next = byId.get(up);
      if (!next || out.includes(next)) break;
      out.push(next);
      up = next.parentId;
    }
    return out;
  };
  const serverOf = (u: Unit): string | null => {
    for (const x of chain(u)) {
      if (isServer.has(x.uid)) return x.uid;
      const id = x.properties["serverId"];
      if (typeof id === "string" && isServer.has(id)) return id;
    }
    return null;
  };
  /** Папка и все, в которых она лежит */
  const folderChain = (id: string): string[] => {
    const out: string[] = [];
    for (let at = byId.get(id); at && isFolder.has(at.uid) && !out.includes(at.uid); at = byId.get(at.parentId ?? ""))
      out.push(at.uid);
    return out;
  };
  /** Хранилище, в котором лежит объект (том); нет — null */
  const archiveOf = (u: Unit): Unit | null => chain(u).slice(1).find(isArchive) ?? null;
  // Область → её устройства
  const areas = new Map<string, Unit[]>();
  for (const u of read.devices) {
    const server = serverOf(u);
    const folders = chain(u).flatMap((x) => x.folders ?? []);
    const archive = archiveOf(u);
    const keys = new Set([
      ...folders.flatMap(folderChain).map((id) => `folder:${id}`),
      // Сам сервер в свою область не входит. Хранилищ и томов в области сервера нет: так её видит сервер правил
      // (раскладка серверов)
      ...(server !== null && server !== u.uid && !isArchive(u) && !archive ? [`server:${server}`] : []),
      // Хранилище целиком — источник событий тома: все его тома, новые войдут сами (прототип 149, F269)
      ...(archive ? [`archive:${archive.uid}`] : []),
      ...(u.domainId ? [`domain:${u.domainId}`] : []),
    ]);
    for (const key of keys) areas.set(key, [...(areas.get(key) ?? []), u]);
  }
  const state = (u: Unit): DeviceState => {
    if (chain(u).some((x) => x.status?.link === "offline")) return "offline";
    return u.properties["enabled"] === false ? "off" : "run";
  };
  return {
    ...read,
    serverOf,
    archiveOf,
    folderChain,
    state,
    inArea: (area: string, uid: string): readonly Unit[] => areas.get(`${area}:${uid}`) ?? [],
    /** Путь под сервером, сверху вниз, вместе с самим устройством */
    path: (u: Unit) => {
      const up = chain(u);
      const end = up.findIndex((x) => isServer.has(x.uid));
      return (end < 0 ? up : up.slice(0, end)).reverse();
    },
  };
}

/** Слова об устройствах: где стоит, сколько недоступно. */
export function useDeviceWords(map: Devices | null) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const kind = (u: Unit) => text(kinds.get(u.kind)?.label);
  const server = (u: Unit) => map?.byId.get(map.serverOf(u) ?? "")?.name ?? t("rules.noServer");
  const down = (units: readonly Unit[]): string => {
    const states = units.map((u) => map?.state(u));
    const count = (s: DeviceState) => states.filter((x) => x === s).length;
    return (["offline", "off"] as const)
      .flatMap((s) => (count(s) ? [t(`rules.down.${s}`, { n: count(s) })] : []))
      .join(", ");
  };
  /** Есть выключенные: им нужно пояснение «выключены: N» (1d11cd74) */
  const anyOff = (units: readonly Unit[]) => units.some((u) => map?.state(u) === "off");
  return { kind, server, down, anyOff, where: (u: Unit) => `${kind(u)} · ${server(u)}` };
}
