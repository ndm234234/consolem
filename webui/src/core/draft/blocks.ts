import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { samePath, type BlockRef } from "./draft";
import { covers, drafts, isTaken, openDrafts, useDrafts, withoutEdits } from "./drafts";

export const keyOf = ({ owner, tab, id }: BlockRef) => `${owner}|${tab}|${id}`;
const isOf = (key: string) => (x: { block?: BlockRef }) => x.block !== undefined && keyOf(x.block) === key;

type State = Pick<ReturnType<typeof drafts.getState>, "drafts" | "steps" | "accepted">;
const everything = (s: State) => [
  ...Object.values(openDrafts(s)).flatMap((d) => d.edits),
  ...Object.values(s.steps).flat(),
];
/** Есть ли в плане правки этого блока. */
export function useBlockChanged(block: BlockRef | null): boolean {
  const key = block && keyOf(block);
  return useDrafts((s) => key !== null && everything(s).some(isOf(key)));
}
/** Есть ли в плане правки блоков этой вкладки. */
export function useChangedTabs(owner: string): (tab: string) => boolean {
  const tabs = useDrafts((s) => [...new Set(ownOf(s, owner).map((b) => b.tab))].sort().join("|")).split("|");
  const typed = useStore(held, (s) =>
    Object.values(s)
      .flatMap((b) => (b.owner === owner ? [b.tab] : []))
      .join("|"),
  ).split("|");
  return (tab) => tabs.includes(tab) || typed.includes(tab);
}

/** Набранное, которое в план не пошло (число вне пределов, нет модели), по полям: блок и для него даёт «Отменить». */
const held = createStore<Readonly<Record<string, BlockRef>>>(() => ({}));
export function holdIn(field: string, block: BlockRef) {
  held.setState({ [field]: block });
  return () => held.setState((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== field)), true);
}
/** Есть ли в блоке набранное, которое в план не пошло. */
export function useBlockHeld(block: BlockRef | null): boolean {
  const key = block && keyOf(block);
  return useStore(held, (s) => Object.values(s).some((b) => keyOf(b) === key));
}
const ownOf = (s: State, owner: string) =>
  everything(s).flatMap(({ block }) => (block?.owner === owner ? [block] : []));

/** Сколько раз правки блока или весь план меняли не в полях: поля со своим состоянием рисуются заново. */
const ALL = "*";
const undone = createStore<Readonly<Record<string, number>>>(() => ({}));
const timesOf = (block: BlockRef | null) => (s: Readonly<Record<string, number>>) =>
  block ? (s[keyOf(block)] ?? 0) + (s[ALL] ?? 0) : 0;
export const useUndone = (block: BlockRef | null) => useStore(undone, timesOf(block));
export const undoneNow = (block: BlockRef) => timesOf(block)(undone.getState());
const again = (key: string) => undone.setState((s) => ({ [key]: (s[key] ?? 0) + 1 }));
/** План изменили не в блоке: очистили или вернули. */
export const renewBlocks = () => again(ALL);
/** Окна, открытые из блоков: сколько их у блока и какие блоки ждут, пока окно закроют. */
const windows = createStore<{ open: Readonly<Record<string, number>>; waiting: readonly string[] }>(() => ({
  open: {},
  waiting: [],
}));
/** Из блока открыли окно; ответ — окно закрыли. Блок, который пора нарисовать заново, ждёт этого: иначе окно исчезло бы
 * вместе с ним. true — дождался и рисуется. */
export function windowFrom(key: string): () => boolean {
  const count = (n: number) => {
    windows.setState((s) => ({ open: { ...s.open, [key]: (s.open[key] ?? 0) + n } }));
  };
  count(1);
  return () => {
    count(-1);
    const { open, waiting } = windows.getState();
    if (open[key] || !waiting.includes(key)) return false;
    windows.setState({ waiting: waiting.filter((x) => x !== key) });
    again(key);
    return true;
  };
}
/** Блоки, чьих правок из was в плане больше нет: их применили или убрали. Остальные не трогаем: в них работают —
 * правка того же поля с новым значением осталась правкой. */
export function renewSince(was: State) {
  const now = drafts.getState();
  const steps = new Set(Object.values(now.steps).flat());
  const gone = [
    ...Object.entries(was.drafts).flatMap(([uid, d]) =>
      d.edits.filter((e) => !now.drafts[uid]?.edits.some((x) => samePath(x.path, e.path))),
    ),
    ...Object.values(was.steps)
      .flat()
      .filter((s) => !steps.has(s)),
  ];
  const keys = gone.flatMap(({ block }) => (block ? [keyOf(block)] : []));
  for (const key of new Set(keys)) {
    if (windows.getState().open[key]) windows.setState((s) => ({ waiting: [...new Set([...s.waiting, key])] }));
    else again(key);
  }
}

/** «Отменить» в блоке: убрать его правки из плана. */
export function undoBlock(block: BlockRef) {
  const key = keyOf(block);
  const mine = isOf(key);
  drafts.setState((s) => ({
    // Отказ сервера относился к правке, которой больше нет
    errors: Object.fromEntries(
      Object.entries(s.errors).map(([uid, errors]) => {
        const gone = s.drafts[uid]?.edits.filter((e) => mine(e) && !isTaken(s.accepted[uid], e)) ?? [];
        return [uid, errors.filter((e) => !gone.some(({ path }) => covers(e, path)))];
      }),
    ),
    drafts: Object.fromEntries(
      Object.entries(s.drafts).flatMap(([uid, d]) => {
        const left = withoutEdits(d, s.accepted[uid], mine);
        return left ? [[uid, left] as const] : [];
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
