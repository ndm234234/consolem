import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { JournalEventCategory } from "../../core/api/gen/contract.schemas";
import { START, type Conditions } from "./conditions";

export const PAGE_SIZES = [50, 100, 200];
const SIZE_KEY = "consolem.journal.pageSize";

interface JournalState {
  view: "events" | "ops";
  /** Система без поиска по журналу: вместо условий — категория */
  category: JournalEventCategory | null;
  conditions: Conditions;
  /** Что в поле поиска; в запрос уходит text — после паузы */
  typed: string;
  text: string;
  /** Момент, от которого считают период */
  now: number;
  cursor: string | null;
  /** Курсоры прежних страниц */
  trail: readonly (string | null)[];
  /** Страница, с которой ушли «Назад» или «Вперёд»: к ней возвращает «Остановить чтение» */
  from: { cursor: string | null; trail: readonly (string | null)[] } | null;
  size: number;
  /** Открытое событие */
  event: string | null;
  /** Событие, к которому пришли по ссылке: страницу с ним ищем, строка моргает */
  reveal: string | null;
  /** События рядом — из всего журнала */
  nearAll: boolean;
  /** Сколько раз просили показать условия */
  asked: number;
  /** Человек остановил чтение: до нового отбора или «Прочитать снова» консоль журнал не читает */
  stopped: boolean;
}
export const journal = createStore<JournalState>(() => ({
  view: "events",
  category: null,
  conditions: START,
  typed: "",
  text: "",
  now: Date.now(),
  cursor: null,
  trail: [],
  from: null,
  size: PAGE_SIZES.find((n) => String(n) === read(SIZE_KEY)) ?? 100,
  event: null,
  reveal: null,
  nearAll: false,
  asked: 0,
  stopped: false,
}));
export const useJournal = <T>(pick: (s: JournalState) => T): T => useStore(journal, pick);

/** Другой отбор: с первой страницы, период — до этой минуты. */
export function refine(change: (c: Conditions) => Conditions, more: Partial<JournalState> = {}) {
  journal.setState((s) => ({
    view: "events",
    conditions: change(s.conditions),
    now: Date.now(),
    cursor: null,
    trail: [],
    from: null,
    reveal: null,
    stopped: false,
    ...more,
  }));
}
export function setPageSize(size: number) {
  save(SIZE_KEY, String(size));
  refine((c) => c, { size });
}

/** Недавние и сохранённые поиски — в этом браузере. */
interface SavedSearch {
  name: string;
  conditions: Conditions;
}
interface Searches {
  saved: readonly SavedSearch[];
  recent: readonly SavedSearch[];
}
const LIMITS = { saved: 8, recent: 5 };
const SEARCH_KEYS = { saved: "consolem.journal.searches", recent: "consolem.journal.recentSearches" };
const searches = createStore<Searches>(() => ({ saved: readList("saved"), recent: readList("recent") }));
export const useSearches = () => useStore(searches);

/** false — браузер не дал записать. */
export function keepSearch(list: keyof Searches, search: SavedSearch): boolean {
  const next = [search, ...searches.getState()[list].filter((s) => s.name !== search.name)].slice(0, LIMITS[list]);
  searches.setState({ [list]: next });
  return save(SEARCH_KEYS[list], JSON.stringify(next));
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function readList(list: keyof Searches): SavedSearch[] {
  try {
    return JSON.parse(read(SEARCH_KEYS[list]) ?? "[]") as SavedSearch[];
  } catch {
    return [];
  }
}
