import { createStore } from "zustand/vanilla";
import type { Place } from "./link";

interface Tab {
  id: string;
  label: string;
}
/** Вкладки, которые выбирали щелчком: у каждого вида своя и последняя вообще. До перезагрузки страницы. */
const memory = createStore<{ byKind: ReadonlyMap<string, Tab>; last: Tab | null }>(() => ({
  byKind: new Map(),
  last: null,
}));

export function rememberTab(kind: string, tab: Tab) {
  memory.setState(({ byKind }) => ({ byKind: new Map(byKind).set(kind, tab), last: tab }));
}
/** Вкладки формы по схеме пронумерованы по порядку: одну и ту же узнаём по подписи. */
const same = (a: Tab) => (b: Tab) => (/^sf\d+$/.test(a.id) ? a.label === b.label : a.id === b.id);

/** Вкладка объекта, который открывают: выбранная у его вида, usual, последняя выбранная, «gen», первая. «!» — usual важнее. */
export function usualTab(kind: string, tabs: readonly Tab[], usual = ""): string | undefined {
  const { byKind, last } = memory.getState();
  const own = byKind.get(kind);
  return (
    tabs.find((t) => `!${t.id}` === usual) ??
    (own && tabs.find(same(own))) ??
    tabs.find((t) => t.id === usual) ??
    (last && tabs.find(same(last))) ??
    tabs.find((t) => t.id === "gen") ??
    tabs[0]
  )?.id;
}
/** Открыть объект там же в дереве; вкладку выберет его карточка. Объекта нет — первый домен. */
export function nodePlace({ slice, group }: Place, node: string | undefined): Place {
  return { app: "hw", ...(node !== undefined && { node }), ...(slice && { slice }), ...(group && { group }) };
}
