import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { TreePathStep, Unit } from "../core/api/gen/contract.schemas";
import { PARENT, samePath, shown, type Draft } from "../core/draft/draft";
import { drafts, editUnit, useDrafts } from "../core/draft/drafts";
import { unitsQuery } from "../core/units/lists";
import { foldersOf } from "../core/units/useFolders";

/** Папка над этой с черновиком; null — она в корне домена. */
export const parentOf = (folder: Unit, draft = drafts.getState().drafts[folder.uid]) =>
  (shown(folder, draft, PARENT) ?? null) as string | null;
/** Перенос папки — в черновик. Вернули на прежнее место — правки нет. */
export const setParent = (folder: Unit, to: string | null) => editUnit(folder, PARENT, to);

const movesIn = (all: Readonly<Record<string, Draft>>) =>
  Object.values(all).filter((d) => d.edits.some((e) => samePath(e.path, PARENT)));
/** Черновики, которые переносят папки. */
export const useMovedFolders = () => useDrafts(useShallow((s) => movesIn(s.drafts)));

/**
 * Папки на местах из черновика. Перенос, который стал невозможен (папки-цели нет, папка оказалась бы внутри себя),
 * здесь не виден: папка стоит, где на сервере.
 */
export function withParents(folders: readonly Unit[], moved: readonly Draft[]): readonly Unit[] {
  if (!moved.length) return folders;
  const home = new Map(folders.map((f) => [f.uid, f.parentId]));
  const parent = new Map(home);
  for (const draft of moved) {
    const { uid } = draft.base;
    const to = parentOf(draft.base, draft);
    if (home.has(uid) && (to === null || home.has(to))) parent.set(uid, to);
  }
  const isInItself = (uid: string) => {
    const seen = new Set<string>();
    for (let at = parent.get(uid); at && !seen.has(at); at = parent.get(at)) {
      if (at === uid) return true;
      seen.add(at);
    }
    return false;
  };
  for (const { base } of moved) if (isInItself(base.uid)) parent.set(base.uid, home.get(base.uid) ?? null);
  return folders.map((f) => {
    const to = parent.get(f.uid) ?? null;
    return to === f.parentId ? f : { ...f, parentId: to };
  });
}

/** Папка, которую черновик ставит в другое место. */
export interface FolderMove {
  folder: Unit;
  /** Где она теперь: папка или домен */
  to: string;
}
export interface FolderPlan {
  moves: readonly FolderMove[];
  /** Путь к объекту, папки на котором стоят по черновику */
  rechain: <S extends TreePathStep>(chain: readonly S[]) => (S | TreePathStep)[];
}
export function folderPlan(folders: readonly Unit[], moved: readonly Draft[]): FolderPlan {
  const now = withParents(folders, moved);
  const { get, chain: above } = foldersOf(now);
  return {
    // Сервер перенёс, а правку ещё не сняли: список папок уже новый, ветки дерева — ещё нет. Перенос остаётся в силе
    moves: moved.flatMap((draft) => {
      const folder = get(draft.base.uid);
      const to = parentOf(draft.base, draft);
      return folder?.parentId === to ? [{ folder, to: to ?? folder.domainId ?? "" }] : [];
    }),
    rechain: (chain) => {
      const at = chain.findLastIndex((s) => get(s.id));
      const [domain] = chain;
      const last = chain[at];
      // Путь начинается с домена
      if (!domain || !last || at < 1) return [...chain];
      return [domain, ...above(last.id).map(({ uid: id, kind, name }) => ({ id, kind, name })), ...chain.slice(at + 1)];
    },
  };
}

/** Папки, которые план выносит из этих, а на сервере они ещё внутри: сервер удалил бы их вместе с ними. */
export function leaving(folders: readonly Unit[], moved: readonly Draft[], ids: readonly string[]): Unit[] {
  const before = foldersOf(folders).chain;
  const { chain: after, get } = foldersOf(withParents(folders, moved));
  const isIn = (chain: readonly Unit[]) => chain.some((f) => ids.includes(f.uid));
  return moved.flatMap(({ base: { uid } }) => (isIn(before(uid)) && !isIn(after(uid)) ? (get(uid) ?? []) : []));
}

const LIST = unitsQuery({ implements: "core.folder/1" });
/** Переносы папок, которые ждут в плане; null — их нет или папки ещё не прочитаны. */
export function useFolderPlan(): FolderPlan | null {
  const moved = useMovedFolders();
  const { data } = useQuery({ ...LIST, enabled: moved.length > 0 });
  return useMemo(() => (moved.length && data ? folderPlan(data, moved) : null), [moved, data]);
}
/** То же вне отрисовки. */
export async function readFolderPlan(client: QueryClient): Promise<FolderPlan | null> {
  const moved = movesIn(drafts.getState().drafts);
  if (!moved.length) return null;
  return folderPlan(await client.query({ ...LIST, staleTime: 60_000 }), moved);
}
/** Кого не дать удалить вместе с этими папками (leaving); null — папки ещё не прочитаны. */
export function useLeaving(ids: readonly string[]): Unit[] | null {
  const moved = useMovedFolders();
  const { data } = useQuery({ ...LIST, enabled: moved.length > 0 });
  if (!moved.length) return [];
  return data ? leaving(data, moved, ids) : null;
}
