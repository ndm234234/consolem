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
const isHeld = (key: string) => Object.values(held.getState()).some((b) => keyOf(b) === key);
const ownOf = (s: State, owner: string) =>
  everything(s).flatMap(({ block }) => (block?.owner === owner ? [block] : []));

/** Сколько раз правки блока или весь план меняли не в полях: поля со своим состоянием рисуются заново. */
const ALL = "*";
const undone = createStore<Readonly<Record<string, number>>>(() => ({}));
const timesOf = (block: BlockRef | null) => (s: Readonly<Record<string, number>>) =>
  block ? (s[keyOf(block)] ?? 0) + (s[ALL] ?? 0) : 0;
export const useUndone = (block: BlockRef | null) => useStore(undone, timesOf(block));
export const undoneNow = (block: BlockRef) => timesOf(block)(undone.getState());
/** Окна, панели и меню, открытые из блоков: сколько их у блока и пора ли рисовать его заново, когда их закроют. */
const windows = createStore<Readonly<Record<string, { open: number; due: boolean }>>>(() => ({}));
function again(key: string) {
  undone.setState((s) => ({ [key]: (s[key] ?? 0) + 1 }));
  windows.setState((s) =>
    Object.fromEntries(Object.entries(s).map(([k, w]) => [k, key === ALL || key === k ? { ...w, due: false } : w])),
  );
}
/** План изменили не в блоке: очистили или вернули. */
export const renewBlocks = () => again(ALL);
/** Из блока открыли окно; ответ — окно закрыли. Блок, который пора нарисовать заново, ждёт этого: иначе окно исчезло бы
 * вместе с ним. draw рисует: до него и после — фокус. */
export function windowFrom(key: string, draw: (again: () => void) => void) {
  const count = (n: number) =>
    windows.setState((s) => ({ [key]: { open: (s[key]?.open ?? 0) + n, due: s[key]?.due ?? false } }));
  count(1);
  return () => {
    count(-1);
    // Не сразу: вместо закрытого окна в тот же миг встаёт следующее («Загрузка…» → форма), а фокус ещё не вернулся
    setTimeout(() => {
      const { [key]: own, ...others } = windows.getState();
      if (!own || own.open > 0) return;
      windows.setState(others, true);
      // Выбранное в окне в план ещё не пошло: новый рисунок его потерял бы
      if (own.due && !isHeld(key)) draw(() => again(key));
    });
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
    const own = windows.getState()[key];
    if (own?.open) windows.setState({ [key]: { ...own, due: true } });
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
