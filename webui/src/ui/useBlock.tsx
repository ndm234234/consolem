import { createContext, useContext, type PointerEvent, type SyntheticEvent } from "react";
import { keyOf, useUndone } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { workIn } from "../core/draft/working";

/** Карточка какого объекта и на какой вкладке; null — блоки вне карточки, своих правок у них нет. */
export const CardPlace = createContext<Pick<BlockRef, "owner" | "tab"> | null>(null);

/** Блок, внутри которого рисуется поле. */
export const BlockAt = createContext<BlockRef | null>(null);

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
