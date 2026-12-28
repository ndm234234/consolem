// Когда пункт перенесли, помнит сам пункт. Из двух переставленных соседей переехать мог любой: план называет того, кого
// двигали последним
const MOVED = new WeakMap<object, number>();

export function markMoved(item: object) {
  MOVED.set(item, performance.now());
}
/** Пункт исправили — это новый объект, а перенесли его всё равно: правка в его ветке его места не меняет. */
export function keepMark<T extends object>(was: object, now: T): T {
  const time = MOVED.get(was);
  if (time !== undefined) MOVED.set(now, time);
  return now;
}
/** 0 — его не переносили. */
export const movedAt = (item: object) => MOVED.get(item) ?? 0;
