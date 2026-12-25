import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../api/gen/contract.schemas";
import { compareText } from "../i18n/compare";
import { useSystem } from "../kinds/SystemProvider";
import { hasProfile } from "../kinds/system";
import { once } from "../once";
import { useMovedFolders, withParents } from "./folderParents";
import { unitsQuery } from "./lists";

const PROFILE = "core.folder/1";
const NONE: readonly Unit[] = [];
/** «Без папки» домена: id тот же, что у группы в дереве. */
export const noFolderId = (domainId: string) => `nofolder:${domainId}`;

/** Папки системы и путь к каждой, на местах из черновика, как в дереве. on = false — не читать. */
export function useFolders(on = true) {
  const { kinds } = useSystem();
  const has = hasProfile(kinds, PROFILE);
  const { data, error, refetch } = useQuery({ ...unitsQuery({ implements: PROFILE }), enabled: on && has });
  const moved = useMovedFolders();
  return useMemo(
    () => ({
      ...foldersOf(withParents(data ?? NONE, moved)),
      /** Прочитаны; папок в системе нет — читать нечего */
      ready: !has || data !== undefined,
      error,
      retry: () => void refetch(),
    }),
    [data, moved, has, error, refetch],
  );
}

/** Папки нужны многим, а порядок и вложенность — немногим: их считаем, когда спросят. */
export function foldersOf(units: readonly Unit[]) {
  const byId = new Map(units.map((u) => [u.uid, u]));
  const chains = new Map<string, readonly Unit[]>();
  /** Папка и все папки над ней, от верхней */
  const chain = (uid: string): readonly Unit[] => {
    const known = chains.get(uid);
    const unit = byId.get(uid);
    if (known || !unit) return known ?? [];
    const own = [...(unit.parentId === null ? [] : chain(unit.parentId)), unit];
    chains.set(uid, own);
    return own;
  };
  const names = (uid: string) => chain(uid).map((u) => u.name);
  const compare = (a: Unit, b: Unit): number => {
    const [x, y] = [names(a.uid), names(b.uid)];
    const at = x.findIndex((name, i) => name !== y[i]);
    return at < 0 ? x.length - y.length : compareText(x[at] ?? "", y[at] ?? "", true);
  };
  // Порядок дерева: вложенная — под своей
  const list = once(() => {
    const inside = new Map<string, Unit[]>();
    const top: Unit[] = [];
    for (const unit of units) {
      const { parentId } = unit;
      if (parentId === null || !byId.has(parentId)) top.push(unit);
      else inside.set(parentId, [...(inside.get(parentId) ?? []), unit]);
    }
    const withInner = (unit: Unit): Unit[] => [unit, ...(inside.get(unit.uid) ?? []).flatMap(withInner)];
    return top.flatMap(withInner);
  });
  const places = once(() => new Map(units.toSorted(compare).map((u, i) => [u.uid, i])));
  return {
    size: units.length,
    list,
    get: (uid: string) => byId.get(uid),
    chain,
    path: (uid: string) => names(uid).join(" / "),
    /** Путь без неё самой; у верхней — пусто */
    above: (uid: string) => names(uid).slice(0, -1).join(" / "),
    /** Место по алфавиту полных путей: папки одного здания рядом */
    order: (uid: string) => places().get(uid) ?? units.length,
    /** Она и все её подпапки */
    nested: (uid: string) => list().flatMap((f) => (chain(f.uid).some((x) => x.uid === uid) ? [f.uid] : [])),
  };
}
