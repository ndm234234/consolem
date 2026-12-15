import { heldBlocks, useHeldBlocks } from "../core/draft/blocks";
import { drafts } from "../core/draft/drafts";

/** Есть ли у карточки объекта правки не в плане. */
export const hasOpenEdits = (uid: string) => heldBlocks(drafts.getState(), uid).length > 0;

/** Есть ли на вкладке правки не в плане. */
export function useUnfinished(uid: string): (tab: string) => boolean {
  const blocks = useHeldBlocks(uid);
  return (tab) => blocks.some((b) => b.tab === tab);
}
