import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Просьба поставить фокус в поле, которого ещё нет на экране: его покажет переход. Старше этого — не в счёт. */
const FRESH_MS = 5_000;
const asked = createStore<{ key: string | null; at: number }>(() => ({ key: null, at: 0 }));
/** Метка поля объекта на экране (data-field). */
export const keyOf = (uid: string, path: readonly string[]) => `${uid} ${path.join("/")}`;

function take(input: HTMLInputElement) {
  input.scrollIntoView({ block: "center" });
  input.focus();
  input.select();
}

/** Поле объекта на экране: фокус в него, текст выделен. false — такого поля, которое можно править, на экране нет. */
export function focusField(uid: string, path: readonly string[]): boolean {
  const input = document.querySelector<HTMLInputElement>(
    `input[data-field="${CSS.escape(keyOf(uid, path))}"]:not(:disabled):not([readonly])`,
  );
  if (!input) return false;
  take(input);
  return true;
}

/** Фокус в поле, когда оно появится на экране. */
export function askFocus(uid: string, path: readonly string[]) {
  asked.setState({ key: keyOf(uid, path), at: Date.now() });
}

/** Поле объекта, в которое ставят фокус снаружи: «Переименовать» из меню, когда строки объекта нет в дереве. */
export function useFocusable(uid: string, path: readonly string[]) {
  const key = keyOf(uid, path);
  const ref = useRef<HTMLInputElement>(null);
  const mine = useStore(asked, (s) => s.key === key);
  useEffect(() => {
    const input = ref.current;
    if (!mine || !input || input.disabled) return;
    const fresh = Date.now() - asked.getState().at < FRESH_MS;
    asked.setState({ key: null, at: 0 });
    if (fresh) take(input);
  }, [mine]);
  return { ref, "data-field": key };
}
