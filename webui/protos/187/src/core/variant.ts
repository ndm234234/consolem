import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Только в прототипе: вид журнала. Номер в адресе — место в списке с единицы: ?v=1 */
export const VARIANTS = ["bar", "left", "feed"] as const;
export type Variant = (typeof VARIANTS)[number];

const asked = Number(new URLSearchParams(window.location.search).get("v") ?? 1);
const store = createStore<{ v: Variant }>(() => ({ v: VARIANTS[asked - 1] ?? "bar" }));

export const useVariant = () => useStore(store, (s) => s.v);

/** Без перезагрузки: она вернула бы учебные данные к началу. Состояние истории принадлежит переходам консоли. */
export function setVariant(v: Variant) {
  store.setState({ v });
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(VARIANTS.indexOf(v) + 1));
  window.history.replaceState(window.history.state, "", url);
}
