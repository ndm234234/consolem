import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { TreePathStep, Unit } from "../core/api/gen/contract.schemas";
import type { Draft } from "../core/draft/draft";
import { drafts } from "../core/draft/drafts";
import { movesIn, parentOf, useMovedFolders, withParents } from "../core/units/folderParents";
import { unitsQuery } from "../core/units/lists";
import { foldersOf } from "../core/units/useFolders";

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
/** Папки внутри этих на сервере, на любой глубине, в порядке дерева: сервер удаляет их вместе с этими. */
export function innerFolders(folders: readonly Unit[], ids: readonly string[]): Unit[] {
  const { list, chain } = foldersOf(folders);
  return list().filter((f) => chain(f.uid).some(({ uid }) => uid !== f.uid && ids.includes(uid)));
}

/** Столько папок окно удаления называет по именам: все на большой системе оно не вместит */
const NAMES = 10;
export const folderNames = (list: readonly Unit[]) => ({
  n: list.length,
  names: list
    .slice(0, NAMES)
    .map((f) => `«${f.name}»`)
    .join(", "),
  more: Math.max(0, list.length - NAMES),
});

/** Удаление этих папок: inner — вложенные, их сервер удалит тоже; held — кого не дать удалить (leaving).
 * null — список папок ещё не прочитан заново: по старому окно назвало бы не всех. */
export function useFolderDelete(ids: readonly string[]): {
  inner: Unit[] | null;
  held: Unit[] | null;
  error: Error | null;
} {
  const moved = useMovedFolders();
  const { data, error, isFetchedAfterMount } = useQuery({ ...LIST, enabled: ids.length > 0 });
  if (!ids.length) return { inner: [], held: [], error: null };
  if (error || !data || !isFetchedAfterMount) return { inner: null, held: null, error };
  return { inner: innerFolders(data, ids), held: leaving(data, moved, ids), error: null };
}
/** Папки из ids, вместе с которыми сервер сейчас удалил бы вынесенную планом. Пока шёл отсчёт, план мог измениться. */
export async function readHolding(client: QueryClient, ids: readonly string[]): Promise<ReadonlySet<string>> {
  const moved = movesIn(drafts.getState().drafts);
  if (!moved.length || !ids.length) return new Set();
  const folders = await client.query({ ...LIST, staleTime: 0 });
  const { chain } = foldersOf(folders);
  const above = leaving(folders, moved, ids).flatMap((f) => chain(f.uid).map((x) => x.uid));
  return new Set(above.filter((uid) => ids.includes(uid)));
}
