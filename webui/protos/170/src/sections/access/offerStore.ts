import { createStore } from "zustand/vanilla";

interface Offer {
  /** Какие каталоги предложить синхронизировать */
  ids: readonly string[];
  /** Какие уже синхронизируются: об итоге скажет уведомление */
  running: readonly string[];
}
/** Предложение живёт дольше окна плана и страницы, с которой применили черновик. */
export const syncOffer = createStore<Offer>(() => ({ ids: [], running: [] }));
