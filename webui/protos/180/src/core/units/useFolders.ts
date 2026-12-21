import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../api/gen/contract.schemas";
import { compareText } from "../i18n/compare";
import { unitsQuery } from "./lists";

const NONE: readonly Unit[] = [];
/** «Без папки» домена: id тот же, что у группы в дереве. */
export const noFolderId = (domainId: string) => `nofolder:${domainId}`;

/** Папки системы и путь к каждой. */
export function useFolders(on = true) {
  const list = useQuery({ ...unitsQuery({ implements: "core.folder/1" }), enabled: on }).data ?? NONE;
  return useMemo(() => foldersOf(list), [list]);
}

function foldersOf(units: readonly Unit[]) {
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
  const inside = new Map<string, Unit[]>();
  const top: Unit[] = [];
  for (const unit of units) {
    const { parentId } = unit;
    if (parentId === null || !byId.has(parentId)) top.push(unit);
    else inside.set(parentId, [...(inside.get(parentId) ?? []), unit]);
  }
  const withInner = (unit: Unit): Unit[] => [unit, ...(inside.get(unit.uid) ?? []).flatMap(withInner)];
  const list = top.flatMap(withInner);
  const places = new Map(units.toSorted(compare).map((u, i) => [u.uid, i]));
  return {
    list,
    get: (uid: string) => byId.get(uid),
    chain,
    path: (uid: string) => names(uid).join(" / "),
    /** Путь без неё самой; у верхней — пусто */
    above: (uid: string) => names(uid).slice(0, -1).join(" / "),
    /** Место по алфавиту полных путей: папки одного здания рядом */
    order: (uid: string) => places.get(uid) ?? list.length,
    /** Она и все её подпапки */
    nested: (uid: string) => list.flatMap((f) => (chain(f.uid).some((x) => x.uid === uid) ? [f.uid] : [])),
  };
}
