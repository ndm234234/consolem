import { useState } from "react";
import { createStore } from "zustand/vanilla";

interface Pressed {
  at: DOMRect | null;
  /** Кнопка, если последней была мышь, а не клавиша */
  button: HTMLElement | null;
  /** Из дерева и карточки последней нажали карточку */
  card: boolean;
}
const last = createStore<Pressed>(() => ({ at: null, button: null, card: false }));
function remember({ target }: PointerEvent) {
  if (target instanceof Element)
    last.setState((s) => ({
      card: target.closest("main") !== null || (s.card && target.closest("#aside") === null),
      at: (target.closest("button, [role=treeitem]") ?? target).getBoundingClientRect(),
      button: target.closest<HTMLElement>("button, a[href], [role=button]"),
    }));
}
// В проверках без браузера документа нет
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", remember, true);
  document.addEventListener("keydown", () => last.setState({ button: null }), true);
}

/** Место последнего нажатия: кнопки, которой уже может не быть. */
export function pressedAt() {
  const at = last.getState().at ?? new DOMRect(8, 8);
  return { getBoundingClientRect: () => at };
}

/** Клавишу нажали в карточке: фокус в ней, а если его нет нигде — последней щёлкнули её, а не дерево. */
export function isInCard({ target }: KeyboardEvent): boolean {
  return target instanceof Element && target !== document.body ? target.closest("main") !== null : last.getState().card;
}

/** Кнопка, которую нажали мышью, а фокуса она не получила: Safari на Mac его кнопкам не даёт. */
function unfocused(): HTMLElement | null {
  const { button } = last.getState();
  const at = document.activeElement;
  return button && button !== at && (!at || at.contains(button)) ? button : null;
}
/**
 * Фокус после закрытия окна — на кнопке, которая его открыла, и там, где браузер её фокусом не отметил. Остальные
 * случаи верно решает Base UI. back: false — фокус уже переставили.
 */
export function useFocusBack(back?: () => boolean): { finalFocus?: () => HTMLElement | boolean } {
  const [button] = useState(unfocused);
  if (!button) return back ? { finalFocus: back } : {};
  return {
    finalFocus: () => {
      const at = document.activeElement;
      const moved = at !== null && at !== document.body && !at.closest("[role=dialog], [role=alertdialog]");
      if (moved || back?.() === false) return false;
      return button.isConnected ? button : true;
    },
  };
}
