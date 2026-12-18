import { isRecord } from "../../core/draft/draft";

/** Столбцы таблицы пользователей после «Логина» в обычном порядке; true — сначала виден. */
const USUAL = {
  name: true,
  email: false,
  source: false,
  roles: true,
  twoFactor: true,
  created: false,
  lastLogin: true,
  state: true,
};
export type ColumnId = keyof typeof USUAL;
export interface Column {
  id: ColumnId;
  on: boolean;
}
const isColumn = (id: unknown): id is ColumnId => typeof id === "string" && Object.hasOwn(USUAL, id);

export const usualColumns = (): Column[] =>
  Object.entries(USUAL).flatMap(([id, on]) => (isColumn(id) ? [{ id, on }] : []));

/** Что запомнил браузер → столбцы: незнакомый отбрасывается, новый встаёт после своего соседа. */
export function readColumns(saved: string | null): Column[] {
  let raw: unknown;
  try {
    raw = JSON.parse(saved ?? "null");
  } catch {
    raw = null;
  }
  const list: Column[] = [];
  for (const x of Array.isArray(raw) ? (raw as unknown[]) : [])
    if (isRecord(x) && isColumn(x["id"]) && typeof x["on"] === "boolean" && !list.some((c) => c.id === x["id"]))
      list.push({ id: x["id"], on: x["on"] });
  if (!list.length) return usualColumns();
  usualColumns().forEach((c, i, all) => {
    if (list.some((x) => x.id === c.id)) return;
    list.splice(list.findIndex((x) => x.id === all[i - 1]?.id) + 1, 0, c);
  });
  return list;
}
export const turnColumn = (list: readonly Column[], id: ColumnId, on: boolean): Column[] =>
  list.map((c) => (c.id === id ? { ...c, on } : c));
/** Поставить столбец на место другого. */
export function placeColumn(list: readonly Column[], id: ColumnId, at: ColumnId): Column[] {
  const from = list.findIndex((c) => c.id === id);
  const to = list.findIndex((c) => c.id === at);
  const next = [...list];
  const [moved] = next.splice(from, 1);
  if (!moved || to < 0) return [...list];
  next.splice(to, 0, moved);
  return next;
}
export const isUsual = (list: readonly Column[]) => JSON.stringify(list) === JSON.stringify(usualColumns());
