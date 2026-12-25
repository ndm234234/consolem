import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { unitsQuery } from "../core/units/lists";
import { foldersOf } from "../core/units/useFolders";
import { useMovedFolders, withParents } from "../core/units/folderParents";

export interface FolderName {
  uid: string;
  /** Путь: «Офис / Главное здание» */
  name: string;
  domainId: string;
  /** Она и папки над ней — с черновиком, как в дереве */
  path: readonly string[];
  /** То же на сервере: перенос папки ещё ждёт в плане */
  onServer: readonly string[];
}
const folders = unitsQuery({ implements: "core.folder/1" });
const domains = unitsQuery({ implements: "core.domain/1" });

/** Все папки с путём: вложенная — под своей; и они же по доменам. */
export function useAllFolders() {
  const list = useQuery(folders).data;
  const roots = useQuery(domains).data;
  const moved = useMovedFolders();
  return useMemo(() => {
    const all = list && flat(withParents(list, moved), list);
    const groups = (roots ?? []).map((domain) => ({
      domain,
      folders: (all ?? []).filter((f) => f.domainId === domain.uid),
    }));
    return { all, groups: groups.filter((g) => g.folders.length) };
  }, [list, roots, moved]);
}

function flat(units: readonly Unit[], served: readonly Unit[]): FolderName[] {
  const { chain: before } = foldersOf(served);
  const { list, path, chain } = foldersOf(units);
  return list().map(({ uid, domainId }) => ({
    uid,
    name: path(uid),
    domainId: domainId ?? "",
    path: chain(uid).map((f) => f.uid),
    onServer: before(uid).map((f) => f.uid),
  }));
}
