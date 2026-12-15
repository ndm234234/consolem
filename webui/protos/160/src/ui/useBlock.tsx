import { createContext, useContext, type SyntheticEvent } from "react";
import { useUndone } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { workIn } from "../core/draft/working";

/** Карточка какого объекта и на какой вкладке; null — блоки вне карточки, своих правок у них нет. */
export const CardPlace = createContext<Pick<BlockRef, "owner" | "tab"> | null>(null);

const handlers = (work: (e: SyntheticEvent) => void) => ({
  onPointerDownCapture: work,
  onKeyDownCapture: work,
  onClickCapture: work,
  onInputCapture: work,
  onChangeCapture: work,
  onBlurCapture: work,
});
/** Вне блоков. Ставят на корень консоли: его обработчики срабатывают раньше обработчиков блока. */
export const outsideBlocks = handlers(() => workIn(null));

/** Блок карточки: правки, сделанные внутри него (и в окнах, которые он открыл), в плане помечены им. */
export function useBlock(id: string) {
  const place = useContext(CardPlace);
  const block: BlockRef | null = place && { ...place, id };
  return { block, undone: useUndone(block), touch: block ? handlers(() => workIn(block)) : {} };
}
