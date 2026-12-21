import { useQuery } from "@tanstack/react-query";
import type { ListUnitsParams, Unit } from "../../../core/api/gen/contract.schemas";
import { groupPlace } from "../../../core/units/group";
import { findUnits } from "../../../core/units/lists";
import { useFolders } from "../../../core/units/useFolders";

const AT_ONCE = 4;
/** Камеры папок по нескольку папок за раз, пока их не наберётся max: папок бывает сотни, а контракт берёт одну на запрос. */
export async function camerasOf(
  places: readonly ListUnitsParams[],
  max: number,
  read: (place: ListUnitsParams) => Promise<readonly Unit[]>,
): Promise<Unit[]> {
  const found = new Map<string, Unit>();
  for (let i = 0; i < places.length && found.size < max; i += AT_ONCE)
    for (const list of await Promise.all(places.slice(i, i + AT_ONCE).map(read)))
      for (const camera of list) found.set(camera.uid, camera);
  return [...found.values()];
}

/** Камеры папки и её подпапок. Нужны, когда камеры всей системы в список мастера не вошли; folder undefined — читать не надо. */
export function useFolderCameras(folder: string | undefined, within: ListUnitsParams, max: number) {
  const folders = useFolders(folder !== undefined);
  const none = groupPlace(folder ?? "");
  const places: ListUnitsParams[] =
    folder === undefined
      ? []
      : none
        ? [{ noFolder: true, domainId: none.ownerId }]
        : folders.nested(folder).map((folderId) => ({ folderId }));
  const { data, error } = useQuery({
    queryKey: ["units", "wizardFolder", within, places, max],
    enabled: folder !== undefined && folders.ready,
    staleTime: 0,
    queryFn: ({ signal }) =>
      camerasOf(places, max + 1, (place) =>
        findUnits({ implements: "vms.camera/1", ...within, ...place }, max + 1, signal),
      ),
  });
  return {
    list: data?.slice(0, max),
    /** Показаны не все: есть ещё */
    more: (data?.length ?? 0) > max,
    ready: folder === undefined || data !== undefined,
    error: folder === undefined ? null : (error ?? folders.error),
  };
}
