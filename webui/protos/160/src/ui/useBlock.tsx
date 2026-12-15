import { createContext, useContext, useEffect, useRef, type SyntheticEvent } from "react";
import { useStore } from "zustand";
import { keyOf, shownBlock, useUndone } from "../core/draft/blocks";
import type { BlockRef } from "../core/draft/draft";
import { workIn } from "../core/draft/working";

/** Карточка какого объекта и на какой вкладке; null — блоки вне карточки, правки идут сразу в план. */
export const CardPlace = createContext<Pick<BlockRef, "owner" | "tab"> | null>(null);

const handlers = (work: (e: SyntheticEvent) => void) => ({
  onPointerDownCapture: work,
  onKeyDownCapture: work,
  onClickCapture: work,
  onInputCapture: work,
  onChangeCapture: work,
  onBlurCapture: work,
});
/** Вне блоков правка идёт сразу в план. Ставят на корень консоли: его обработчики срабатывают раньше обработчиков блока. */
export const outsideBlocks = handlers(() => workIn(null));

/** Блок карточки: правки, сделанные внутри него (и в окнах, которые он открыл), ждут в нём. */
export function useBlock(id: string, title: string) {
  const place = useContext(CardPlace);
  const block: BlockRef | null = place && { ...place, id, title };
  const ref = useRef<HTMLElement>(null);
  const key = block && keyOf(block);
  const shown = useStore(shownBlock, (s) => key !== null && s.key === key);
  useEffect(() => {
    if (!shown) return;
    ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    shownBlock.setState({ key: null });
  }, [shown]);
  return { block, ref, shown, undone: useUndone(block), touch: block ? handlers(() => workIn(block)) : {} };
}
