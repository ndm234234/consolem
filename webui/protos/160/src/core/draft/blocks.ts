import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { BlockRef } from "./draft";
import { drafts, useDrafts } from "./drafts";

export const keyOf = ({ owner, tab, id }: BlockRef) => `${owner}|${tab}|${id}`;
const isOf = (key: string) => (x: { block?: BlockRef }) => x.block !== undefined && keyOf(x.block) === key;

type State = Pick<ReturnType<typeof drafts.getState>, "drafts" | "steps">;
const everything = (s: State) => [...Object.values(s.drafts).flatMap((d) => d.edits), ...Object.values(s.steps).flat()];
/** Есть ли в плане правки этого блока. */
export function useBlockChanged(block: BlockRef | null): boolean {
  const key = block && keyOf(block);
  return useDrafts((s) => key !== null && everything(s).some(isOf(key)));
}
/** Есть ли в плане правки блоков этой вкладки. */
export function useChangedTabs(owner: string): (tab: string) => boolean {
  const tabs = useDrafts((s) => [...new Set(ownOf(s, owner).map((b) => b.tab))].sort().join("|")).split("|");
  return (tab) => tabs.includes(tab);
}
const ownOf = (s: State, owner: string) =>
  everything(s).flatMap(({ block }) => (block?.owner === owner ? [block] : []));

/** Сколько раз правки блока или весь план меняли не в полях: поля со своим состоянием рисуются заново. */
const ALL = "*";
const undone = createStore<Readonly<Record<string, number>>>(() => ({}));
export const useUndone = (block: BlockRef | null) =>
  useStore(undone, (s) => (block ? (s[keyOf(block)] ?? 0) + (s[ALL] ?? 0) : 0));
const again = (key: string) => undone.setState((s) => ({ [key]: (s[key] ?? 0) + 1 }));
/** План изменили не в блоке: очистили, вернули, применили, убрали строку. */
export const renewBlocks = () => again(ALL);

/** «Отменить» в блоке: убрать его правки из плана. */
export function undoBlock(block: BlockRef) {
  const key = keyOf(block);
  const mine = isOf(key);
  drafts.setState((s) => ({
    drafts: Object.fromEntries(
      Object.entries(s.drafts).flatMap(([uid, d]) => {
        const edits = d.edits.filter((e) => !mine(e));
        return edits.length ? [[uid, { ...d, edits }] as const] : [];
      }),
    ),
    steps: Object.fromEntries(
      Object.entries(s.steps)
        .map(([owner, steps]) => [owner, steps.filter((x) => !mine(x))] as const)
        .filter(([, steps]) => steps.length),
    ),
  }));
  again(key);
}
