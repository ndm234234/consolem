import { useRef, type KeyboardEvent, type MouseEvent as Click } from "react";

/** Shift при выборе галочки. Firefox не называет его в щелчке, который делает пробел: берём из отпущенной клавиши. */
export function useShift() {
  const space = useRef(false);
  return {
    onKeyUp: (e: KeyboardEvent) => {
      space.current = e.key === " " && e.shiftKey;
    },
    /** Событие галочки пришло с Shift. detail 0 — щелчок сделала клавиша, а не мышь */
    held: (e: Event) => {
      const byKey = space.current;
      space.current = false;
      return e instanceof MouseEvent && (e.shiftKey || (byKey && e.detail === 0));
    },
  };
}

/** Щелчок с Shift по <label> строки, мимо галочки. Firefox такой щелчок галочке не передаёт: выбираем сами, во всех браузерах. */
export function shiftOnRow(e: Click, pick: () => void) {
  if (!e.shiftKey || e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  pick();
}
