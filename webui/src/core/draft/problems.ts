import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Ошибки черновика, которые видит только карточка (начало диапазона больше конца): с ними «Применить» не пускает.
 * Ключ — uid объекта карточки, значение — причина словами. Карточка сообщает их, пока она на экране. */
export const problems = createStore<Readonly<Record<string, string>>>(() => ({}));

/** Карточка объекта uid сообщает ошибку своего черновика; null — ошибки нет. Карточку закрыли — ошибка снята. */
export function useDraftProblem(uid: string, text: string | null) {
  useEffect(() => {
    // Замена, а не слияние: снятая ошибка уходит из состояния
    problems.setState((s) => (text === null ? without(s, uid) : s[uid] === text ? s : { ...s, [uid]: text }), true);
    return () => problems.setState((s) => without(s, uid), true);
  }, [uid, text]);
}

/** Первая ошибка этих объектов; без uids — любая. null — применять можно. */
export const useProblem = (uids?: readonly string[]): string | null => useStore(problems, (s) => problemOf(s, uids));

export function problemOf(all: Readonly<Record<string, string>>, uids?: readonly string[]): string | null {
  const keys = uids ?? Object.keys(all);
  for (const uid of keys) {
    const text = all[uid];
    if (text !== undefined) return text;
  }
  return null;
}

const without = (s: Readonly<Record<string, string>>, uid: string) =>
  uid in s ? Object.fromEntries(Object.entries(s).filter(([id]) => id !== uid)) : s;
