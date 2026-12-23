import { queryOptions, useQuery } from "@tanstack/react-query";
import { useDeferredValue } from "react";
import { runKind } from "../../core/ops/kindAction";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { archiveSpec } from "./archive";
import { diskRoot, nasProblem, str, type FoundVolume, type VolumePlace, type VolumeProps } from "./volume";

/** Параметры команды, которой этот вид ищет тома с записями; null — вид её не объявил. */
function findParams({ kinds }: Pick<System, "kinds">, kind: string): Record<string, unknown> | null {
  const action = kinds.get(kind)?.actions?.find((a) => a.id === "findVolumes");
  return action ? ((action.params?.["properties"] ?? {}) as Record<string, unknown>) : null;
}
export function useCanFind(place: VolumePlace) {
  const system = useSystem();
  const params = findParams(system, place.kind);
  return {
    can: system.can("runKindAction") && !!params && place.address !== "bucket",
    /** Сервер ищет в папке, которую назвал человек; иначе — на всех дисках */
    byPath: place.address === "disk" && !!params?.["path"],
  };
}

/**
 * Вид, чьей командой ищут записи на дисках сервера; null — такого нет. Резервное хранилище и «Инциденты» команды не
 * объявляют, но диски у хранилищ одного сервера общие: спрашиваем командой того вида, у которого она есть.
 */
function finderOf(system: System, kind: string): string | null {
  if (!system.can("runKindAction")) return null;
  const onDisks = (id: string) => archiveSpec(system, id).address === "disk" && findParams(system, id) !== null;
  return [kind, ...system.kinds.keys()].find(onDisks) ?? null;
}
export const useFinder = (kind: string) => finderOf(useSystem(), kind);
/** Какие записи остались на диске сервера; null — система этого не сообщает. */
export function leftQuery(system: System, { kind, serverId }: VolumePlace, disk: string, now: string) {
  const finder = finderOf(system, kind);
  if (finder === null || serverId === null) return null;
  const byPath = !!findParams(system, finder)?.["path"];
  return foundQuery(finder, { serverId, ...(byPath && { path: diskRoot(disk) }) }, now);
}

/** now — при каком состоянии спросили: сменилось — ответ устарел. */
export const foundQuery = (kind: string, params: Readonly<Record<string, unknown>>, now = "") =>
  queryOptions({
    queryKey: ["findVolumes", kind, JSON.stringify(params), now],
    gcTime: 0,
    retry: false,
    queryFn: async () => (await runKind(kind, "findVolumes", { params })).result["items"] as FoundVolume[],
  });

/** Тома с записями: на дисках сервера или в папке NAS. on — адрес и пароль NAS введены до конца; now — как у foundQuery. */
export function useFound(place: VolumePlace, path: string, nas: VolumeProps, on: boolean, now: string) {
  const { can, byPath } = useCanFind(place);
  const onNas = place.address === "nas";
  const { serverId } = place;
  const server = serverId === null ? {} : { serverId };
  const params = onNas
    ? { disk: str(nas["disk"]).trim(), login: str(nas["login"]).trim(), password: str(nas["password"]), ...server }
    : { ...server, ...(byPath && { path: path.trim() }) };
  const asked = useDeferredValue(params);
  const key = JSON.stringify(asked);
  // Отложенные параметры отстают от полей на одну отрисовку: ready уже по новым полям, а запрос ушёл бы со старыми
  const settled = key === JSON.stringify(params);
  const ready = onNas ? on && nasProblem(nas) === null : serverId !== null && (!byPath || path.trim() !== "");
  const found = useQuery({ ...foundQuery(place.kind, asked, now), enabled: can && ready && settled });
  const all = ready && settled ? (found.data ?? []) : [];
  const type = place.object ? "object" : "block";
  return {
    ready,
    searching: found.isFetching || (can && ready && !settled),
    error: settled ? found.error : null,
    list: all.filter((f) => f.storage === type),
    /** Тома другого типа хранения: сюда их не подключить */
    other: all.filter((f) => f.storage !== type).length,
  };
}

/** Найденный том → свойства нового тома: сервер подключит его без форматирования. */
export function foundProps(found: FoundVolume, nas: VolumeProps | null): VolumeProps {
  const { disk, mode, dir, file, sizeBytes } = found;
  return {
    disk,
    sizeBytes,
    attachExisting: true,
    ...((!nas || mode === "dir") && { mode }),
    ...(dir && { dir }),
    ...(file && { file }),
    ...(nas && { login: nas["login"], ...(nas["password"] !== undefined && { password: nas["password"] }) }),
  };
}

export function foundName(found: FoundVolume): string {
  if (found.mode === "dir") return found.dir ?? found.disk;
  return found.mode === "file" ? `${found.dir ?? found.disk}\\${found.file ?? ""}` : found.disk;
}
