import { createContext, useContext, useEffect, type PointerEvent, type SyntheticEvent } from "react";
import { keyOf, useUndone, windowFrom } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { workIn } from "../core/draft/working";

/** Карточка какого объекта и на какой вкладке; null — блоки вне карточки, своих правок у них нет. */
export const CardPlace = createContext<Pick<BlockRef, "owner" | "tab"> | null>(null);

/** Блок, внутри которого рисуется поле. */
export const BlockAt = createContext<BlockRef | null>(null);

const FOCUSABLE = "button, input, select, textarea, a[href]";
/** Нарисовать блок заново. Элемент с фокусом в новом рисунке уже другой: фокус встаёт на такой же по счёту. */
function keepFocus(draw: () => void) {
  const was = document.activeElement;
  const card = was?.closest("[data-block]");
  const all = () => [...(card?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
  const at = all().findIndex((x) => x === was);
  draw();
  if (at < 0) return;
  setTimeout(() => {
    if (document.activeElement === document.body) all()[at]?.focus();
  });
}
/** Окно, панель или меню из блока: пока оно открыто, «Применить» не рисует этот блок заново. */
export function useWindowFrom() {
  const block = useContext(BlockAt);
  const key = block && keyOf(block);
  useEffect(() => (key === null ? undefined : windowFrom(key, keepFocus)), [key]);
}

const handlers = (work: (e: SyntheticEvent) => void) => ({
  onPointerDownCapture: work,
  // Фигуру тянут: фокус при нажатии уходит из поля другого блока, и его blur назвал бы тот блок
  onPointerMoveCapture: (e: PointerEvent) => {
    if (e.buttons) work(e);
  },
  onPointerUpCapture: work,
  onFocusCapture: work,
  onKeyDownCapture: work,
  onClickCapture: work,
  onInputCapture: work,
  onChangeCapture: work,
  onBlurCapture: work,
});
/** Вне блоков. Ставят на корень консоли: его обработчики срабатывают раньше обработчиков блока. */
export const outsideBlocks = handlers(() => workIn(null));

/** Блок карточки: правки, сделанные внутри него (и в окнах, которые он открыл), в плане помечены им. По data-block к
 * блоку ведёт отказ сервера (reachField). */
export function useBlock(id: string) {
  const place = useContext(CardPlace);
  const block: BlockRef | null = place && { ...place, id };
  return {
    block,
    undone: useUndone(block),
    touch: block ? { ...handlers(() => workIn(block)), "data-block": keyOf(block) } : {},
  };
}
