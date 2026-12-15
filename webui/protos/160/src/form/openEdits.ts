import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

export interface Start {
  now: readonly unknown[];
  back: (() => void) | undefined;
  /** «Применить» заканчивает правку */
  untilApplied?: true;
}
/** Раздел в правке → значения, с которых её начали. */
type Sections = ReadonlyMap<string, Start>;

// Правка раздела переживает переход на другую вкладку объекта. Ключ — объект и вкладка
const edits = createStore<{ open: ReadonlyMap<string, Sections> }>(() => ({ open: new Map() }));
const NONE: Sections = new Map();
const keyOf = (uid: string, page: string) => `${uid}|${page}`;

export const useOpenEdits = (uid: string, page: string) => useStore(edits, (s) => s.open.get(keyOf(uid, page)) ?? NONE);
export function setOpenEdit(uid: string, page: string, section: string, start: Start | null) {
  edits.setState(({ open }) => {
    const sections = new Map(open.get(keyOf(uid, page)));
    if (start) sections.set(section, start);
    else sections.delete(section);
    return { open: new Map(open).set(keyOf(uid, page), sections) };
  });
}
/** Есть ли у объекта раздел в правке на любой вкладке. */
export const hasOpenEdits = (uid: string) =>
  [...edits.getState().open].some(([key, list]) => key.startsWith(`${uid}|`) && list.size > 0);
/** Ушли с объекта. */
export const closeEdits = (uid: string) =>
  edits.setState(({ open }) => ({ open: new Map([...open].filter(([key]) => !key.startsWith(`${uid}|`))) }));

/** Правки объекта применили. */
export const closeApplied = (uid: string) =>
  edits.setState(({ open }) => ({
    open: new Map(
      [...open].map(([key, list]) => [
        key,
        key.startsWith(`${uid}|`) ? new Map([...list].filter(([, s]) => !s.untilApplied)) : list,
      ]),
    ),
  }));

/** Есть ли на вкладке раздел в правке. Вкладка — конец имени страницы: «camera.vid». */
export function useUnfinished(uid: string): (tab: string) => boolean {
  const open = useStore(edits, (s) => s.open);
  return (tab) =>
    [...open].some(([key, list]) => key.startsWith(`${uid}|`) && key.split(".").at(-1) === tab && list.size > 0);
}
