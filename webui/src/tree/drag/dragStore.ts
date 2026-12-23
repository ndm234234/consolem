import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Place } from "../../core/nav/link";
import { nav } from "../../core/nav/nav";

/** Перенос мышью: что видно в строках дерева и у курсора. Дерево целиком на это не подписано. */
interface Drag {
  /** Подпись у курсора; null — не переносят */
  chip: { text: string; no: boolean; x: number; y: number } | null;
  /** Ключи переносимых строк */
  src: ReadonlySet<string>;
  /** Ключ строки-цели */
  over: string | null;
  /** Строки, которые моргают после переноса: «папка/объект» — конец ключа строки */
  flash: ReadonlySet<string>;
  /** Объект, на чью новую строку перейти, когда она появится; from — где человек был: ушёл сам — уводить нельзя */
  select: { uid: string; from: Place } | null;
}
const NONE: ReadonlySet<string> = new Set();
export const drag = createStore<Drag>(() => ({ chip: null, src: NONE, over: null, flash: NONE, select: null }));
export const useDrag = <T>(pick: (s: Drag) => T): T => useStore(drag, pick);
export const endDrag = () => drag.setState({ chip: null, src: NONE, over: null });

export const flashSuffix = (key: string) => key.split("/").slice(-2).join("/");
const FLASH_MS = 3000;
export function flashRows(pairs: readonly (readonly [folder: string, uid: string])[], select?: string) {
  const flash = new Set(pairs.map(([folder, uid]) => `${folder}/${uid}`));
  drag.setState({ flash, select: select === undefined ? null : { uid: select, from: nav.getState().place } });
  setTimeout(() => {
    if (drag.getState().flash === flash) drag.setState({ flash: NONE, select: null });
  }, FLASH_MS);
}

/** Как выглядит строка во время переноса и после него. */
export const useRowLook = (key: string) =>
  useDrag((s) => {
    if (s.over === key) return s.chip?.no ? "drop-no" : "drop";
    if (s.src.has(key)) return "drag-src";
    return s.flash.size && s.flash.has(flashSuffix(key)) ? "acc-flash" : "";
  });
