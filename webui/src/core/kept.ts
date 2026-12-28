import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

interface Slot {
  owner: string;
  value: unknown;
}
const kept = createStore<Readonly<Record<string, Slot | undefined>>>(() => ({}));

/** Запомнить до перезагрузки: увидит useKept с тем же ключом. */
export const keep = (key: string, value: unknown, owner = "") => kept.setState({ [key]: { owner, value } });

/** Что запомнено сейчас: для действия, которое кончилось без экрана. */
export const keptNow = <T>(key: string, first: T): T => {
  const slot = kept.getState()[key];
  return slot ? (slot.value as T) : first;
};

/**
 * Как useState, но значение живёт до перезагрузки: уход на другую вкладку и на другой объект его не теряет.
 * owner — чьё значение: открыли то же у другого, и прежнее забыто. Без ключа — обычный useState.
 */
export function useKept<T>(key: string | undefined, first: T, owner = ""): [value: T, set: (next: T) => void] {
  const local = useState(first);
  const slot = useStore(kept, (s) => (key === undefined ? undefined : s[key]));
  const stale = slot !== undefined && slot.owner !== owner;
  useEffect(() => {
    if (stale && key !== undefined) kept.setState({ [key]: undefined });
  }, [key, stale]);
  if (key === undefined) return local;
  return [slot && !stale ? (slot.value as T) : first, (next) => keep(key, next, owner)];
}

/** Поиск по списку с этим именем. */
export const useKeptQuery = (list: string | undefined) => useKept(list && `${list}.q`, "");
