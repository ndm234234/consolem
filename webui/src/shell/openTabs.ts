import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../core/api/gen/contract.schemas";

interface OpenTabs {
  unit: Unit | null;
  tabs: readonly { id: string; label: string }[];
  /** Какая из них открыта; "" — карточки на экране уже нет */
  tab: string;
}
// Вкладки объекта, открытого последним: поиск в шапке находит и их
const opened = createStore<OpenTabs>(() => ({ unit: null, tabs: [], tab: "" }));
export const useOpenTabs = () => useStore(opened);
/** Карточка объекта uid сейчас на экране. */
export const isShown = (uid: string) => {
  const { unit, tab } = opened.getState();
  return unit?.uid === uid && tab !== "";
};
/** Перейти на вкладку tab объекта uid нельзя: она уже открыта или её нет (правили в «Все параметры», а открыта
 * настройка). */
export const isTabUseless = (uid: string, tab: string) => {
  const { tabs, tab: now } = opened.getState();
  return isShown(uid) && (tab === now || (tabs.length > 0 && !tabs.some((x) => x.id === tab)));
};

export function useShowTabs(unit: Unit, tabs: OpenTabs["tabs"], tab: string) {
  useEffect(() => {
    opened.setState({ unit, tabs, tab });
  });
  useEffect(() => () => opened.setState({ tab: "" }), []);
}
