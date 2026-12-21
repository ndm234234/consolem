import { queryOptions, useQuery } from "@tanstack/react-query";
import { useDeferredValue } from "react";
import { runKind } from "../../core/ops/kindAction";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nasProblem, str, type VolumePlace, type VolumeProps } from "./volume";

/** Том с записями, который нашёл сервер. */
export interface FoundVolume {
  disk: string;
  mode: "part" | "file" | "dir";
  dir?: string;
  file?: string;
  sizeBytes: number;
  storage: "block" | "object";
  recordsFrom: string;
  recordsTo: string;
  archiveName: string;
  serverName: string;
  /** false — записи другого сервера консоль не покажет */
  recordsVisible?: boolean;
}

export function useCanFind(place: VolumePlace) {
  const { kinds, can } = useSystem();
  const action = kinds.get(place.kind)?.actions?.find((a) => a.id === "findVolumes");
  const params = action?.params?.["properties"] as Record<string, unknown> | undefined;
  return {
    can: can("runKindAction") && !!action && place.address !== "bucket",
    /** Сервер ищет в папке, которую назвал человек; иначе — на всех дисках */
    byPath: place.address === "disk" && !!params?.["path"],
  };
}

/** now — при каком состоянии спросили: сменилось — ответ устарел. */
export const foundQuery = (kind: string, params: Readonly<Record<string, unknown>>, now = "") =>
  queryOptions({
    queryKey: ["findVolumes", kind, JSON.stringify(params), now],
    gcTime: 0,
    retry: false,
    queryFn: async () => (await runKind(kind, "findVolumes", { params })).result["items"] as FoundVolume[],
  });

/** Тома с записями: на дисках сервера или в папке NAS. on — адрес и пароль NAS введены до конца. */
export function useFound(place: VolumePlace, path: string, nas: VolumeProps, on: boolean) {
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
  const found = useQuery({ ...foundQuery(place.kind, asked), enabled: can && ready && settled });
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
