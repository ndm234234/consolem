import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { nav } from "../../core/nav/nav";

export type PickKind = "role" | "user";
/** Выбранные строки. last — ключ строки, от которой считает Shift. */
export interface Kept {
  ids: ReadonlySet<string>;
  last: string | null;
  /** Выбирали всех, и среди них был тот, кто выбирает */
  skippedMe: boolean;
}
export const NOTHING: Kept = { ids: new Set(), last: null, skippedMe: false };
interface Shared extends Kept {
  kind: PickKind | null;
}
// Выбор один на дерево и списки раздела и одного вида: либо роли, либо пользователи
const store = createStore<Shared>(() => ({ ...NOTHING, kind: null }));
nav.subscribe(({ place }) => {
  if (place.app !== "acc") clearPicks();
});

export function putPicks(kind: PickKind, next: Kept) {
  if (next.ids.size) store.setState({ ...next, kind });
  else if (store.getState().kind === kind) clearPicks();
}
export function clearPicks() {
  if (store.getState().kind) store.setState({ ...NOTHING, kind: null });
}
/** Выбранное этого вида; без вида — ничего. */
export const useKeptPicks = (kind: PickKind | undefined): Kept =>
  useStore(store, (s) => (kind !== undefined && s.kind === kind ? s : NOTHING));
