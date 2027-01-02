import { createStore } from "zustand/vanilla";
import type { Pinned } from "./rows";

/** Раскрытие дерева: у каждого среза и группировки своё. Хранится в браузере, запись общая с прежней консолью. */
interface TreeState {
  /** «срез|группировка» → id раскрытых; «!id» — закрытая область, которая по умолчанию раскрыта */
  open: Record<string, string[]>;
  groupOf: Record<string, string>;
  pinned: Pinned;
  /** Номер просьбы показать открытый объект: сменился — его строка прокручивается в окно */
  wish: number;
  /** Строка, по которой щёлкнули: ключи до неё. Объект бывает в дереве не раз */
  picked: string | null;
  /** Ищем раздел, где лежит объект: пока ответа нет, на рельсе выделен прежний раздел, а не первый попавшийся */
  seekingFrom: string | null;
}
const KEY = "consolem.treeOpen";
const GROUP_KEY = "consolem.next.treeGroup";

function read<T>(key: string, isValue: (v: unknown) => v is T): Record<string, T> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (typeof saved !== "object" || !saved) return {};
    return Object.fromEntries(Object.entries(saved).filter((e): e is [string, T] => isValue(e[1])));
  } catch {
    return {};
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Хранилище браузера закрыто: раскрытие живёт до перезагрузки
  }
}
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isString = (v: unknown): v is string => typeof v === "string";

export const treeState = createStore<TreeState>(() => ({
  open: read(KEY, isIds),
  groupOf: read(GROUP_KEY, isString),
  pinned: new Map(),
  wish: 0,
  picked: null,
  seekingFrom: null,
}));

export const isOpen = (ids: readonly string[] | undefined, id: string, byDefault: boolean) =>
  ids?.includes(id) === true || (byDefault && ids?.includes(`!${id}`) !== true);

export function setOpen(view: string, ids: string[], to: boolean) {
  const was = treeState.getState().open;
  const rest = (was[view] ?? []).filter((x) => !ids.includes(x.replace(/^!/, "")));
  const open = { ...was, [view]: [...rest, ...ids.map((id) => (to ? id : `!${id}`))] };
  treeState.setState({ open });
  write(KEY, open);
}
export function collapseAll(view: string) {
  const open = { ...treeState.getState().open, [view]: [] };
  treeState.setState({ open });
  write(KEY, open);
}
export const ALL_SLICES = "*";
/** Кнопка «Папки»: положение общее на все срезы. */
export function setFolders(on: boolean) {
  const groupOf = { [ALL_SLICES]: on ? "on" : "off" };
  treeState.setState({ groupOf });
  write(GROUP_KEY, groupOf);
}
