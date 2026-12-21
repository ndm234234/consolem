import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listUnits, runUnitAction } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts, type DraftStep } from "../../core/draft/drafts";
import { isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages, unitQuery } from "../../core/units/queries";
import { useSettled } from "../export/useOrder";
import { foundQuery, useCanFind } from "./useFound";
import { pathKey, str, usualFolder, type Disk, type TakenPlace, type VolumePlace, type VolumeProps } from "./volume";
import { archiveSpec, canEncrypt } from "./archive";
import { kindsUnder } from "../AddDialog";

const NONE: Unit[] = [];

/** Хранилища и тома домена. */
export function useStorages(domainId: string | null) {
  const { can, limits } = useSystem();
  const read = (what: string) => ({
    queryKey: ["units", "storages", what, domainId],
    enabled: can("listUnits") && domainId !== null,
    queryFn: () =>
      allPages((page) => listUnits({ implements: what, domainId: domainId ?? "", limit: limits.pageMax, ...page })),
  });
  const archives = useQuery(read("vms.archive/1"));
  const volumes = useQuery(read("vms.volume/1"));
  return {
    archives: archives.data ?? NONE,
    volumes: volumes.data ?? NONE,
    ready: !!archives.data && !!volumes.data,
    error: archives.error ?? volumes.error,
  };
}

/** Чьё это хранилище и какие у него тома. */
export function placeOf(system: System, archive: Unit): VolumePlace {
  const { provider, storage } = archive.properties;
  const spec = archiveSpec(system, archive.kind);
  return {
    address: spec.address,
    provider: typeof provider === "string" ? provider : null,
    object: spec.address === "bucket" || storage === "object",
    serverId: archive.parentId,
    domainId: archive.domainId ?? null,
    kind: archive.kind,
    archiveId: archive.uid,
    name: archive.name,
    encrypted: archive.properties["encrypted"] === true,
  };
}

/** Вид тома, который шифруют своим ключом; null — том этого хранилища так не шифруют. self — том уже создан. */
export function useVolumeCrypt({ kind, object }: Pick<VolumePlace, "kind" | "object">, self?: Unit): string | null {
  const system = useSystem();
  if (!object || !system.feature("archiveEncryption") || !canEncrypt(archiveSpec(system, kind), "object")) return null;
  const volume = self?.kind ?? kindsUnder(system, kind).find((k) => isOf(system, k, "vms.volume/1"));
  const fields = system.kinds.get(volume ?? "")?.schema["properties"] as Record<string, unknown> | undefined;
  return volume !== undefined && fields?.["encryptionKey"] ? volume : null;
}

/** Тома, которые ждут «Применить». */
export function plannedVolumes(system: System, steps: readonly DraftStep[]) {
  return steps.flatMap((step) => {
    const { createUnit } = step.item;
    return createUnit && isOf(system, createUnit.kind, "vms.volume/1")
      ? [{ step, name: createUnit.name ?? "", archiveId: step.item.uid, properties: createUnit.properties }]
      : [];
  });
}

/**
 * Чужие тома рядом с этим: других хранилищ, из плана и те, от которых остались записи. Записи без хранилища сервер ищет
 * по папке, поэтому консоль спрашивает о папке, где собирается создать том.
 */
export function useTakenPlaces(place: VolumePlace, volume: VolumeProps | null) {
  const system = useSystem();
  const { serverId, archiveId, domainId, address } = place;
  const { archives, volumes } = useStorages(domainId);
  const steps = useDrafts((s) => s.steps);
  const { byPath } = useCanFind(place);
  const usual = usualFolder(place, str(volume?.["disk"]));
  const dir = str(volume?.["dir"]).trim();
  const settled = useSettled(dir) === dir;
  const inUsual = `${pathKey(dir)}\\`.startsWith(`${pathKey(usual)}\\`);
  // Корень диска не спрашиваем: сервер обошёл бы весь диск
  const isFolder = /[^\\/][\\/]+[^\\/]|^\/[^/]/.test(dir);
  const ask = byPath && serverId !== null && !!volume && volume["mode"] !== "part" && (inUsual || isFolder);
  const folder = inUsual ? usual : dir;
  // Хранилище удалили, пока окно открыто, — его записи могли остаться: спрашиваем снова
  const now = volumes.map((v) => v.uid).join();
  const left = useQuery({
    ...foundQuery(place.kind, { serverId, path: folder }, now),
    enabled: ask && (inUsual || settled),
  });
  const others = new Map(
    archives.filter((a) => a.parentId === serverId && a.uid !== archiveId).map((a) => [a.uid, a.name]),
  );
  const planned = plannedVolumes(system, Object.values(steps).flat());
  const taken: TakenPlace[] = [
    ...[...volumes.map((v) => ({ archiveId: v.parentId ?? "", properties: v.properties })), ...planned].flatMap((v) => {
      const owner = others.get(v.archiveId);
      return owner === undefined ? [] : [{ owner, left: false, properties: v.properties }];
    }),
    ...(left.data ?? []).map((f) => ({ owner: f.archiveName, left: true, properties: { ...f } })),
  ];
  return {
    taken: address === "disk" ? taken : [],
    searching: ask && left.isPending,
    /** Сервер не сказал, есть ли в папке записи */
    unknown: ask && left.isError,
  };
}

interface ServerDisk {
  disk: string;
  sizeBytes?: number;
  system?: boolean;
  removable?: boolean;
  freeBytes?: number;
}

/** Диски, на которые служба сервера не может писать. Сервер не ответил — о праве ничего не знаем. */
function useReadOnlyDisks(serverId: string | null): ReadonlySet<string> | undefined {
  const { can, kinds } = useSystem();
  const asks = can("runUnitAction") && !!kinds.get("server")?.actions?.some((a) => a.id === "files.list");
  return useQuery({
    queryKey: ["folders", "drives", serverId],
    enabled: asks && serverId !== null,
    retry: false,
    queryFn: async () => {
      const answer = await runUnitAction(serverId ?? "", "files.list", { params: { path: "" } });
      const { items = [] } = ("result" in answer ? answer.result : {}) as {
        items?: { name: string; access?: string }[];
      };
      const closed = items.filter((d) => d.access === "none" || d.access === "read");
      return new Set(closed.map((d) => d.name.toUpperCase()));
    },
  }).data;
}

/** Диски сервера хранилища: сколько на них места и чем они заняты. self — том, который правят. */
export function useDisks(place: VolumePlace, self?: Unit): Disk[] {
  const system = useSystem();
  const { serverId, archiveId, address } = place;
  const server = useQuery({ ...unitQuery(serverId ?? ""), enabled: serverId !== null && address === "disk" });
  const { archives, volumes } = useStorages(place.domainId);
  const steps = useDrafts((s) => s.steps);
  const readOnly = useReadOnlyDisks(address === "disk" ? serverId : null);
  return useMemo(() => {
    const list = server.data?.status?.observed?.["disks"];
    const disks = Array.isArray(list) ? (list as ServerDisk[]) : [];
    const here = new Map(archives.filter((a) => a.parentId === serverId).map((a) => [a.uid, a]));
    const saved = volumes
      .filter((v) => v.uid !== self?.uid && here.has(v.parentId ?? ""))
      .map((v) => ({ archiveId: v.parentId ?? "", properties: v.properties, planned: false }));
    const planned = plannedVolumes(system, Object.values(steps).flat())
      .filter((v) => here.has(v.archiveId))
      .map((v) => ({ ...v, properties: v.properties, planned: true }));
    return disks.map((d): Disk => {
      const on = [...saved, ...planned].filter((v) => v.properties["disk"] === d.disk);
      // Раздел занимает диск целиком — даже у этого хранилища он важнее, чем «уже том», как в старой
      const part = on.find((v) => v.properties["mode"] === "part");
      const mine = on.some((v) => v.archiveId === archiveId);
      const bytes = (v: { properties: VolumeProps }) => Number(v.properties["sizeBytes"] ?? 0);
      // Сервер вычел свои тома; место этого тома доступно ему же, а тома из плана ещё не созданы
      const own = self?.properties["disk"] === d.disk ? bytes(self) : 0;
      const waits = on.filter((v) => v.planned).reduce((sum, v) => sum + bytes(v), 0);
      return {
        disk: d.disk,
        sizeBytes: d.sizeBytes ?? null,
        system: d.system === true,
        removable: d.removable === true,
        writable: !readOnly?.has(d.disk.toUpperCase()),
        free: d.freeBytes === undefined ? null : Math.max(0, d.freeBytes + own - waits),
        taken: part ? { by: here.get(part.archiveId)?.name ?? "" } : mine ? { by: null } : null,
        others: on.length,
      };
    });
  }, [server.data, archives, volumes, steps, system, serverId, archiveId, self, readOnly]);
}
