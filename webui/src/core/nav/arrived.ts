import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useNav } from "./nav";

/** Сколько моргает место, куда привела ссылка */
export const SHOW_MS = 2600;
// Какой приход по ссылке уже отморгал: вернулись в то же место без ссылки — оно не моргает
const store = createStore<{ shown: number }>(() => ({ shown: 0 }));

/** Сюда только что пришли по ссылке: заголовок и строка моргают. */
export function useArrived(): boolean {
  const flash = useNav((s) => s.flash);
  const here = useNav((s) => s.linked === s.place);
  const shown = useStore(store, (s) => s.shown);
  return here && shown !== flash;
}

/** Отсчёт моргания — один на страницу. */
export function useArrivedTimer() {
  const flash = useNav((s) => s.flash);
  useEffect(() => {
    const timer = setTimeout(() => store.setState({ shown: flash }), SHOW_MS);
    return () => clearTimeout(timer);
  }, [flash]);
}
