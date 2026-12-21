import type { Unit } from "../../core/api/gen/contract.schemas";
import { compareText } from "../../core/i18n/compare";
import type { CameraLine } from "./archiveCameras";
import { addRow, changeRow, dropRow, rowsOf, type Context, type Row } from "./recording";

/** Записи камеры, которые можно менять: по одной на хранилище, основная — первой. */
export const liveRows = (rows: readonly Row[]): Row[] => rows.filter((r) => !r.readOnly);
/** Все хранилища камеры: и те, что за неё задал сервер, и те, куда она пишет только по правилу. */
export const shownRows = (rows: readonly Row[]): Row[] => rows.filter((r) => r.archiveId !== "");
/** Основная запись камеры: по ней таблица сортирует. */
export function homeOf(rows: readonly Row[]): Row | null {
  const on = liveRows(rows);
  return on.find((r) => r.main) ?? on.find((r) => r.recordMode !== "backup") ?? on[0] ?? null;
}
/** Та же камера, но про одну запись; null — камера не пишет. */
export const lineAt = (line: CameraLine, row: Row | null): CameraLine => ({
  ...line,
  row,
  archiveId: row?.archiveId ?? "",
});
export const atHome = (line: CameraLine): CameraLine => lineAt(line, homeOf(line.rows));
/** Куда камера пишет сейчас, без черновика: отбор и числа считают по применённому. */
export const homesNow = (unit: Unit): string[] => [
  ...new Set(shownRows(rowsOf(unit.properties, unit)).map((r) => r.archiveId)),
];

/** Чем черновик отличается от применённого: что было на месте нового хранилища и какие камера оставит. */
export function movesOf({ unit, rows }: CameraLine): { was: Map<string, string | null>; gone: string[] } {
  const before = liveRows(rowsOf(unit.properties, unit)).map((r) => r.archiveId);
  const now = liveRows(rows).map((r) => r.archiveId);
  const gone = before.filter((id) => !now.includes(id));
  const added = now.filter((id) => !before.includes(id));
  return { was: new Map(added.map((id, i) => [id, gone[i] ?? null])), gone: gone.slice(added.length) };
}

/** Запись, к которой относится действие: в выбранном хранилище или единственная; null — её нет или их несколько. */
export function sourceOf({ rows }: CameraLine, scope: string | null): Row | null {
  const live = liveRows(rows);
  return live.find((r) => r.archiveId === scope) ?? (live.length === 1 ? (live[0] ?? null) : null);
}

/** Ещё одно хранилище. Хранилище, которое убрали в этом же черновике, возвращается с прежними настройками. */
export function addHome({ unit, rows }: CameraLine, to: string, context: Context): Row[] {
  if (shownRows(rows).some((r) => r.archiveId === to)) return [...rows];
  const saved = liveRows(rowsOf(unit.properties, unit));
  const old = saved.find((r) => r.archiveId === to);
  const live = liveRows(rows);
  const closed = rows.filter((r) => r.readOnly);
  const main = live.find((r) => r.main);
  if (old) {
    const first = old.main || !main;
    const rest = first ? live.map((r) => demote(r, saved)) : live;
    const order = (r: Row) => (r.main ? -1 : saved.findIndex((s) => s.archiveId === r.archiveId) + 1 || Infinity);
    const all = [...rest, { ...old, main: first }].toSorted((a, b) => order(a) - order(b) || 0);
    return changeRow([...all, ...closed], to, {}, context);
  }
  const was = homeOf(saved);
  // Камеру выключили в этом же черновике: срок и поток остаются
  if (!live.length && was)
    return changeRow([{ ...was, main: true }, ...closed], was.archiveId, { archiveId: to }, context);
  const next = addRow(rows, to, context);
  const like = main?.recordMode;
  return like && like !== "replica" && context.modes(to).includes(like)
    ? changeRow(next, to, { recordMode: like }, context)
    : next;
}
/** Было дополнительным, стало основным, основное вернули: предзапись, взятая у камеры, уходит. */
function demote(row: Row, saved: readonly Row[]): Row {
  const { preRecordSec, ...rest } = row;
  const old = saved.find((r) => r.archiveId === row.archiveId);
  const keep = preRecordSec !== undefined && !(old && !old.main && old.preRecordSec === undefined);
  return { ...rest, ...(keep && { preRecordSec }), main: false };
}

/** Убрать одно хранилище камеры; последнее — камера не пишет никуда. */
export function dropHome({ rows }: CameraLine, id: string, context: Context): Row[] {
  return liveRows(rows).some((r) => r.archiveId !== id) ? dropRow(rows, id, context) : rows.filter((r) => r.readOnly);
}

/** Перенос одной записи: меняется только хранилище, режим, срок, поток и предзапись остаются. */
export function moveHome(line: CameraLine, from: string, to: string, context: Context): Row[] {
  if (shownRows(line.rows).some((r) => r.archiveId === to)) return [...line.rows];
  // Вернули хранилище, в которое камера пишет сейчас, — вернулись и его настройки
  const old = liveRows(rowsOf(line.unit.properties, line.unit)).find((r) => r.archiveId === to);
  if (!old) return changeRow(line.rows, from, { archiveId: to }, context);
  const next = line.rows.map((r) => (r.archiveId === from ? { ...old, main: r.main } : r));
  return changeRow(next, to, {}, context);
}

export const HOME_SORTS = ["name", "home", "mode", "ret", "days"] as const;
export type HomeSort = (typeof HOME_SORTS)[number];
interface Words {
  archive: (id: string) => string;
  mode: (line: CameraLine) => string;
  /** Срок хранилища */
  days: (archiveId: string) => number;
}
/** По столбцу; камеры без записи — всегда в конце. */
export function sortHomes(lines: readonly CameraLine[], by: HomeSort, desc: boolean, words: Words): CameraLine[] {
  const value = (line: CameraLine): string | number | null => {
    const { unit, row, archiveId } = line;
    if (by === "name") return unit.name;
    if (!row) return null;
    if (by === "home") return words.archive(archiveId);
    if (by === "mode") return words.mode(line);
    // Срок 0 — без ограничения: больше любого
    if (by === "ret") return (row.retentionDays ?? words.days(archiveId)) || Infinity;
    return row.now.depthDays ?? null;
  };
  const sign = desc ? -1 : 1;
  return lines
    .map((line) => ({ line, v: value(line) }))
    .toSorted(({ line: x, v: a }, { line: y, v: b }) => {
      if (a === null || b === null) return Number(a === null) - Number(b === null);
      const order = typeof a === "number" && typeof b === "number" ? (a === b ? 0 : a < b ? -1 : 1) : null;
      return sign * (order ?? compareText(String(a), String(b), true)) || compareText(x.unit.name, y.unit.name, true);
    })
    .map(({ line }) => line);
}
