import { useShallow } from "zustand/react/shallow";
import type { Unit } from "../api/gen/contract.schemas";
import { PARENT, samePath, shown, type Draft } from "../draft/draft";
import { drafts, editUnit, useDrafts } from "../draft/drafts";

/** Папка над этой с черновиком; null — она в корне домена. */
export const parentOf = (folder: Unit, draft = drafts.getState().drafts[folder.uid]) =>
  (shown(folder, draft, PARENT) ?? null) as string | null;
/** Перенос папки — в черновик. Вернули на прежнее место — правки нет. */
export const setParent = (folder: Unit, to: string | null) => editUnit(folder, PARENT, to);

export const movesIn = (all: Readonly<Record<string, Draft>>) =>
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
  const placed = new Set<string>();
  for (const draft of moved) {
    const { uid } = draft.base;
    const to = parentOf(draft.base, draft);
    if (!home.has(uid) || (to !== null && !home.has(to))) continue;
    parent.set(uid, to);
    placed.add(uid);
  }
  const isInItself = (uid: string) => {
    const seen = new Set<string>();
    for (let at = parent.get(uid); at && !seen.has(at); at = parent.get(at)) {
      if (at === uid) return true;
      seen.add(at);
    }
    return false;
  };
  // Папка вернулась на место сервера — круг мог появиться у тех, кого уже проверили: проверяем снова
  for (let bad = [...placed].find(isInItself); bad !== undefined; bad = [...placed].find(isInItself)) {
    parent.set(bad, home.get(bad) ?? null);
    placed.delete(bad);
  }
  return folders.map((f) => {
    const to = parent.get(f.uid) ?? null;
    return to === f.parentId ? f : { ...f, parentId: to };
  });
}
