import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { createStore } from "zustand/vanilla";
import { inPlan, same, valueAt, type BlockRef, type Draft, type Edit } from "./draft";
import { drafts, useDrafts, type DraftStep } from "./drafts";

export const keyOf = ({ owner, tab, id }: BlockRef) => `${owner}|${tab}|${id}`;
const isOf = (key: string) => (x: { block?: BlockRef }) => x.block !== undefined && keyOf(x.block) === key;

type State = Pick<ReturnType<typeof drafts.getState>, "drafts" | "steps">;
const everything = (s: State) => [...Object.values(s.drafts).flatMap((d) => d.edits), ...Object.values(s.steps).flat()];
/** Блоки, в которых правки не в плане; owner — только карточки этого объекта. */
export function heldBlocks(s: State, owner?: string): BlockRef[] {
  const found = new Map<string, BlockRef>();
  for (const { block, held } of everything(s))
    if (held && block && (owner === undefined || block.owner === owner)) found.set(keyOf(block), block);
  return [...found.values()];
}
export const useHeldBlocks = (owner?: string) => {
  const state = useDrafts(useShallow((s) => ({ drafts: s.drafts, steps: s.steps })));
  return heldBlocks(state, owner);
};
export const useHasHeld = (owner: string) => useDrafts((s) => heldBlocks(s, owner).length > 0);

/** Что с блоком: есть правки не в плане, есть правки в плане. */
export function useBlockState(block: BlockRef | null): { held: boolean; planned: boolean } {
  const key = block && keyOf(block);
  return useDrafts(
    useShallow((s) => {
      if (key === null) return { held: false, planned: false };
      const own = everything(s);
      return {
        held: own.some((x) => x.held && isOf(key)(x)),
        planned: own.some((x) => (x.held ? ("path" in x ? inPlan(x) : x.held.was).some(isOf(key)) : isOf(key)(x))),
      };
    }),
  );
}

function change(onEdit: (e: Edit, draft: Draft) => Edit[], onStep: (s: DraftStep) => readonly DraftStep[]) {
  drafts.setState((s) => ({
    drafts: Object.fromEntries(
      Object.entries(s.drafts).flatMap(([uid, d]) => {
        const edits = d.edits.flatMap((e) => onEdit(e, d));
        return edits.length ? [[uid, { ...d, edits }] as const] : [];
      }),
    ),
    steps: Object.fromEntries(
      Object.entries(s.steps)
        .map(([owner, steps]) => [owner, steps.flatMap(onStep)] as const)
        .filter(([, steps]) => steps.length),
    ),
  }));
}
/** «Добавить в план»: правки этих блоков. */
export function planBlocks(blocks: readonly BlockRef[]) {
  const keys = new Set(blocks.map(keyOf));
  const own = ({ block, held }: Edit | DraftStep) => held && block && keys.has(keyOf(block));
  change(
    (e, d) => {
      if (!own(e)) return [e];
      const { held: _, ...rest } = e;
      // Вернули то, что на сервере: в плане этой правки больше нет
      return same(valueAt(d.base, e.path), e.value) ? [] : [rest];
    },
    (s) => {
      if (!own(s)) return [s];
      const { held: _, ...rest } = s;
      return [rest];
    },
  );
}
/** Сколько раз правки блока отменяли: поля со своим состоянием рисуются заново. */
const undone = createStore<Readonly<Record<string, number>>>(() => ({}));
export const useUndone = (block: BlockRef | null) => useStore(undone, (s) => (block ? (s[keyOf(block)] ?? 0) : 0));
const again = (key: string) => undone.setState((s) => ({ [key]: (s[key] ?? 0) + 1 }));
/** «Отменить»: вернуть то, что в плане, а чего в плане нет — то, что на сервере. */
export function undoBlock(block: BlockRef) {
  const own = isOf(keyOf(block));
  change(
    (e) => (e.held && own(e) ? inPlan(e) : [e]),
    (s) => (s.held && own(s) ? s.held.was : [s]),
  );
  again(keyOf(block));
}
/** «Убрать из плана»: правки блока больше не нужны. */
export function unplanBlock(block: BlockRef) {
  const own = isOf(keyOf(block));
  change(
    (e) => (!e.held && own(e) ? [] : [e]),
    (s) => (!s.held && own(s) ? [] : [s]),
  );
  again(keyOf(block));
}

/** Блок, который надо показать: к нему пришли по ссылке. */
export const shownBlock = createStore<{ key: string | null }>(() => ({ key: null }));
export const showBlock = (block: BlockRef) => shownBlock.setState({ key: keyOf(block) });
