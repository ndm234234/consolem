import { compareText } from "../../core/i18n/compare";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { rowsOf, type Props, type Row } from "./recording";

export type Binding = "here" | "free" | "other";

/** Пишет ли камера сюда, в другое хранилище или никуда. */
export function bindingOf(rows: readonly Row[], targets: readonly string[]): Binding {
  const on = rows.filter((r) => r.recordMode !== "none");
  if (on.some((r) => targets.includes(r.archiveId))) return "here";
  return on.length ? "other" : "free";
}

export const SORTS = ["name", "bind", "stream", "pre", "ret", "dec", "days"] as const;
export type Sort = (typeof SORTS)[number] | "alarm";
/** Столбцы таблицы: «Архив тревог» есть только у сервера и в конце. */
export const columnsOf = (alarm: boolean): readonly Sort[] => (alarm ? [...SORTS, "alarm"] : SORTS);
/** Камера в таблице хранилища или сервера. */
export interface CameraLine {
  unit: Unit;
  /** Свойства с черновиком */
  props: Props;
  rows: Row[];
  /** Хранилище строки: куда камера пишет, а если не пишет — куда будет */
  archiveId: string;
  /** Настройка записи сюда; нет — не пишет */
  row: Row | null;
  /** Отбор — по применённому: правка не уводит строку с экрана */
  binding: Binding;
}
/** Регистратор с камерами: свой адрес есть только у него. */
export interface Recorder {
  uid: string;
  name: string;
  ip: string;
}
/** Камеры регистратора держатся вместе, по каналам, — там, где встретилась первая из них. */
export function byRecorder(lines: readonly CameraLine[]): CameraLine[] {
  const groups = new Map<string, CameraLine[]>();
  for (const line of lines) {
    const { uid, parentId } = line.unit;
    groups.set(parentId ?? uid, [...(groups.get(parentId ?? uid) ?? []), line]);
  }
  return [...groups.values()].flatMap((g) =>
    g.length > 1 ? g.toSorted((a, b) => compareText(channelOf(a.unit), channelOf(b.unit), true)) : g,
  );
}
export function channelOf({ properties: { videoChannel, ch } }: Unit): string {
  const v = videoChannel ?? ch;
  return typeof v === "number" || typeof v === "string" ? String(v) : "";
}

export function lineOf(unit: Unit, props: Props, targets: readonly string[]): CameraLine {
  const rows = rowsOf(props, unit);
  const row = rows.find((r) => !r.readOnly && r.recordMode !== "none" && targets.includes(r.archiveId)) ?? null;
  return {
    unit,
    props,
    rows,
    row,
    archiveId: row?.archiveId ?? targets[0] ?? "",
    binding: bindingOf(rowsOf(unit.properties, unit), targets),
  };
}

export const DEFAULT_PRE = 5;
/** Предзапись строки; у репликации её нет. */
export function preOf({ rows, row }: CameraLine): number | null {
  if (!row || row.recordMode === "replica") return null;
  return row.preRecordSec ?? (row.main ? undefined : rows.find((r) => r.main)?.preRecordSec) ?? DEFAULT_PRE;
}

export const DECIMATIONS = ["", "keyframes", "20s", "30s", "60s", "120s", "240s"] as const;
function sortValue(
  line: CameraLine,
  by: Sort,
  days: (archiveId: string) => number,
  alarm: (line: CameraLine) => string | null,
): string | number | null {
  const { unit, row, binding } = line;
  if (by === "name") return unit.name;
  if (by === "bind") return ["here", "other", "free"].indexOf(binding);
  if (by === "alarm") return alarm(line);
  if (!row) return null;
  // Срок 0 — без ограничения: больше любого
  if (by === "ret") return (row.retentionDays ?? days(line.archiveId)) || Infinity;
  if (by === "dec") return DECIMATIONS.findIndex((d) => d === (row.decimation ?? ""));
  if (by === "days") return row.now.depthDays ?? null;
  return by === "pre" ? preOf(line) : (row.stream ?? "");
}

/** По столбцу; пустое — всегда в конце. */
export function sortLines(
  lines: readonly CameraLine[],
  by: Sort,
  desc: boolean,
  days: (archiveId: string) => number,
  /** Архив тревог камеры словами; null — камера не пишет никуда: в конце списка */
  alarm: (line: CameraLine) => string | null = () => null,
): CameraLine[] {
  const sign = desc ? -1 : 1;
  return lines
    .map((line) => ({ line, v: sortValue(line, by, days, alarm) }))
    .toSorted(({ v: a }, { v: b }) => {
      if (a === null || b === null) return Number(a === null) - Number(b === null);
      if (typeof a === "number" && typeof b === "number") return a === b ? 0 : sign * (a < b ? -1 : 1);
      return sign * compareText(String(a), String(b), true);
    })
    .map(({ line }) => line);
}
