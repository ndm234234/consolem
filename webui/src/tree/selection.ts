import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { nav, useNav } from "../core/nav/nav";
import type { Place } from "../core/nav/link";
import { toast } from "../ui/toasts";
import { marked } from "./marks";

/** Какой станет галочка; по самой записи узнают, что чтение всё ещё нужно */
export interface Reading {
  on: boolean;
}
/** Отмеченные объекты: uid. Отметки дерева и таблиц — одни и те же. */
interface Selection {
  ids: ReadonlySet<string>;
  /** Строка, от которой считает Shift */
  anchor: string | null;
  /** Отмечают галочками: щелчок по строке дерева тоже ставит галочку */
  checking: boolean;
  /** Место, поверх которого показана карточка выборки. Перешли дальше — карточка закрыта, отметки остались */
  shownAt: Place | null;
  /** Что внутри отмеченных папок и серверов: у закрытой строки содержимого на экране нет */
  inside: ReadonlyMap<string, readonly string[]>;
  /** Узлы, чьё содержимое консоль читает: галочку человек уже поставил или снял, отметок ещё нет */
  reading: ReadonlyMap<string, Reading>;
  /** Что было на экране до чтения: отказ и снятая галочка возвращают это. Отметили ещё что-то — возвращать нечего */
  before: Pick<Selection, "shownAt" | "checking"> | null;
  /** Объект, на котором отметки сняли: следующая галочка его не берёт */
  left: string | undefined;
}
const EMPTY: Selection = {
  ids: new Set(),
  anchor: null,
  checking: false,
  shownAt: null,
  inside: new Map(),
  reading: new Map(),
  before: null,
  left: undefined,
};
export const selection = createStore<Selection>(() => EMPTY);
const none = (): Selection => ({ ...EMPTY, left: nav.getState().place.node });
export const useSelection = <T>(pick: (s: Selection) => T): T => useStore(selection, pick);

export function clearSelection() {
  selection.setState(none());
}
/** Снять отметки, галочки остаются: выборку удалили, отмечают дальше. */
export function unmarkAll() {
  selection.setState({ ...none(), checking: selection.getState().checking });
}
/** Открыть карточку выборки поверх того, что открыто. */
export function showSelection() {
  selection.setState({ shownAt: nav.getState().place });
}
export function useSelectionShown(): boolean {
  const place = useNav((s) => s.place);
  return useSelection((s) => (s.ids.size > 1 || s.reading.size > 0) && s.shownAt === place);
}

/** Галочку узла нажали, а что внутри него, ещё не известно: карточка выборки уже на месте прежней. */
export function startReading(id: string, on: boolean): Reading {
  const one = { on };
  selection.setState((s) => ({
    reading: new Map(s.reading).set(id, one),
    before: s.reading.size ? s.before : { shownAt: s.shownAt, checking: s.checking },
    checking: true,
    shownAt: nav.getState().place,
  }));
  return one;
}
/** Чтение кончилось. false — его уже отменили: галочку сняли, выборку закрыли. */
export function endReading(id: string, one: Reading): boolean {
  const { reading } = selection.getState();
  if (reading.get(id) !== one) return false;
  selection.setState({ reading: without(reading, id) });
  return true;
}
/** Галочка вернулась к прежней, и на экране снова то, что было до неё. */
export function dropReading(id: string) {
  selection.setState((s) => {
    const reading = without(s.reading, id);
    if (reading.size) return { reading };
    // Ушли дальше — остаёмся там
    const was = s.before && s.shownAt === nav.getState().place ? s.before : null;
    return s.ids.size
      ? { ...was, reading, before: null }
      : { ...EMPTY, left: s.left, checking: was?.checking ?? false };
  });
}
const without = (reading: Selection["reading"], id: string) => new Map([...reading].filter(([key]) => key !== id));

type How = Partial<Pick<Selection, "anchor" | "checking" | "shownAt" | "inside">> & {
  /** Вместо прежних отметок */
  fresh?: boolean;
};
/** Отметить или снять. Больше предела системы не отметить. */
export function useMark() {
  const t = useT();
  const { selectMax } = useSystem().limits;
  return (uids: readonly string[], on: boolean, { fresh, ...how }: How = {}) => {
    const now = selection.getState();
    const { ids, over } = marked(fresh ? new Set() : now.ids, uids, on, selectMax);
    if (over) toast(t("tree.selectMax", { max: selectMax }));
    // Отметки заменили: содержимое прежних узлов уже не нужно
    const reading: Selection["reading"] = fresh ? new Map() : now.reading;
    selection.setState(ids.size || reading.size ? { ids, ...how, reading, before: null } : none());
  };
}
