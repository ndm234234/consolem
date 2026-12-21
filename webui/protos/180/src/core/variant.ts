import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Только в прототипе: чем становится папка на срезе «Детекторы». Номер в адресе — место в списке: ?v=1 */
export const VARIANTS = ["now", "tabs", "table", "flat"] as const;
export type Variant = (typeof VARIANTS)[number];

const asked = new URLSearchParams(window.location.search).get("v");
const store = createStore<{ v: Variant }>(() => ({
  v: (asked === null ? undefined : VARIANTS[Number(asked)]) ?? "tabs",
}));

export const useVariant = () => useStore(store, (s) => s.v);
/** Папка и домен среза «Детекторы» — их собственные страницы, а не общий список. */
export const usePlacePages = () => ["tabs", "table"].includes(useVariant());

/** Без перезагрузки: она вернула бы учебные данные к началу. Состояние истории принадлежит переходам консоли. */
export function setVariant(v: Variant) {
  store.setState({ v });
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(VARIANTS.indexOf(v)));
  window.history.replaceState(window.history.state, "", url);
}
