import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../api/gen/contract.schemas";
import { unitsQuery } from "./lists";

const NONE: Unit[] = [];
/** Папки системы и путь к каждой. */
export function useFolders(on = true) {
  const list = useQuery({ ...unitsQuery({ implements: "core.folder/1" }), enabled: on }).data ?? NONE;
  return useMemo(() => {
    const byId = new Map(list.map((u) => [u.uid, u]));
    /** Папка и все папки над ней, от верхней */
    const chain = (uid: string): Unit[] => {
      const unit = byId.get(uid);
      return unit ? [...(unit.parentId === null ? [] : chain(unit.parentId)), unit] : [];
    };
    return {
      list,
      chain,
      name: (uid: string) => byId.get(uid)?.name ?? uid,
      path: (uid: string) =>
        chain(uid)
          .map((u) => u.name)
          .join(" / ") || uid,
    };
  }, [list]);
}
