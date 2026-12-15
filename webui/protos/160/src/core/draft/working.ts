import { createStore } from "zustand/vanilla";
import type { BlockRef } from "./draft";

/** Блок, в котором человек сейчас работает: его правки в плане помечены этим блоком. null — правка не из блока. */
export const working = createStore<{ at: BlockRef | null }>(() => ({ at: null }));
export function workIn(at: BlockRef | null) {
  if (working.getState().at !== at) working.setState({ at });
}
/** Сделать правку от имени блока at: ответ пришёл позже, и человек уже работает в другом месте. */
export function workedIn(at: BlockRef | null, act: () => void) {
  const now = working.getState().at;
  workIn(at);
  try {
    act();
  } finally {
    workIn(now);
  }
}
