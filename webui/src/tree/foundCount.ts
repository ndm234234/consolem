import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

// Сколько нашло дерево или список раздела: об этом говорит и список под полем поиска
const found = createStore(() => ({ count: 0, busy: false, shown: "", inTree: null as ReadonlySet<string> | null }));
/** Что показывает суженное дерево; null — не сужено или ищет. */
export const setInTree = (inTree: ReadonlySet<string> | null) => {
  found.setState({ inTree });
};
export const useHiddenInTree = (id: string) => useStore(found, (s) => s.inTree !== null && !s.inTree.has(id));
export const useFoundCount = () => useStore(found, (s) => s.count);
/** Дерево ещё ищет набранное: число найденного — прежнее. */
export const useFoundBusy = () => useStore(found, (s) => s.busy);
export const setFoundBusy = (busy: boolean) => {
  found.setState({ busy });
};
export const setFoundCount = (count: number) => {
  found.setState({ count });
};
/** Строки списка слева: их адреса (node или option места). Найденное там поиск не повторяет. */
export const useShownHere = () => useStore(found, (s) => s.shown).split("\n");
/** Список слева на экране нашёл count строк. */
export function useFoundHere(count: number, places: readonly string[] = []) {
  const shown = places.join("\n");
  useEffect(() => {
    found.setState({ count, shown });
    return () => found.setState({ count: 0, shown: "" });
  }, [count, shown]);
}
