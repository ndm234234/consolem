import { createContext, useContext, useEffect, useState, type PointerEvent, type SyntheticEvent } from "react";
import { keyOf, useUndone, windowFrom } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { workIn } from "../core/draft/working";

/** Карточка какого объекта и на какой вкладке; null — блоки вне карточки, своих правок у них нет. */
export const CardPlace = createContext<Pick<BlockRef, "owner" | "tab"> | null>(null);

/** Блок, внутри которого рисуется поле. */
export const BlockAt = createContext<BlockRef | null>(null);

const FOCUSABLE = "button, input, select, textarea, a[href]";
/** Окно открыто из блока: пока оно открыто, «Применить» не рисует этот блок заново. Нарисовал после — кнопка, которая
 * открыла окно, уже другая: фокус встаёт на неё. */
export function useWindowFrom() {
  const block = useContext(BlockAt);
  const key = block && keyOf(block);
  const [opener] = useState(() => document.activeElement);
  useEffect(() => {
    if (key === null) return;
    const close = windowFrom(key);
    return () => {
      const card = opener?.closest("[data-block]");
      const all = () => [...(card?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const at = all().findIndex((x) => x === opener);
      if (!close() || at < 0) return;
      setTimeout(() => {
        if (document.activeElement === document.body) all()[at]?.focus();
      });
    };
  }, [key, opener]);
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
