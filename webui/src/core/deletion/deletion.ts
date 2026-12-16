import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { uuid } from "../uuid";

/** Удаление после подтверждения: до конца отсчёта его отменяют. */
interface Pending {
  key: string;
  ids: readonly string[];
  label: string;
  leftMs: number;
  totalMs: number;
  paused: boolean;
  commit: () => void;
}
const TICK = 250;
const FEW = 3;
export const deletions = createStore<{ list: readonly Pending[] }>(() => ({ list: [] }));
export const useDeletions = () => useStore(deletions, (s) => s.list);
/** Объект ждёт удаления: менять его нельзя. */
export const usePending = (uid: string) => useStore(deletions, (s) => s.list.find((p) => p.ids.includes(uid)));
/** То же без отсчёта: карточка не перерисовывается на каждый его шаг. */
export const useIsPending = (uid: string) => useStore(deletions, (s) => s.list.some((p) => p.ids.includes(uid)));

export function scheduleDelete(ids: readonly string[], label: string, commit: () => void) {
  const totalMs = ids.length > FEW ? 15_000 : 10_000;
  const pending: Pending = {
    key: uuid(),
    ids,
    label,
    leftMs: totalMs,
    totalMs,
    paused: false,
    commit,
  };
  deletions.setState((s) => ({ list: [...s.list, pending] }));
  tick(pending.key);
}
export function cancelDelete(key: string) {
  deletions.setState((s) => ({ list: s.list.filter((p) => p.key !== key) }));
}
/** Курсор на уведомлении — отсчёт стоит. */
export function pauseDelete(key: string, paused: boolean) {
  update(key, (p) => ({ ...p, paused }));
}

function update(key: string, change: (p: Pending) => Pending) {
  deletions.setState((s) => ({ list: s.list.map((p) => (p.key === key ? change(p) : p)) }));
}
function tick(key: string) {
  setTimeout(() => {
    const now = deletions.getState().list.find((p) => p.key === key);
    if (!now) return;
    if (now.leftMs <= TICK && !now.paused) {
      cancelDelete(key);
      now.commit();
      return;
    }
    if (!now.paused) update(key, (p) => ({ ...p, leftMs: p.leftMs - TICK }));
    tick(key);
  }, TICK);
}
