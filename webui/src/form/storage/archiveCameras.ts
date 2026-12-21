import type { Unit } from "../../core/api/gen/contract.schemas";
import { rowsOf, type Props, type Row } from "./recording";

export type Binding = "here" | "free" | "other";

/** Привязана ли камера сюда, к другому хранилищу или ни к какому. «Только по правилу» — тоже привязана. */
export function bindingOf(rows: readonly Row[], targets: readonly string[]): Binding {
  const on = rows.filter((r) => r.archiveId !== "" && (r.recordMode !== "none" || !r.readOnly));
  if (on.some((r) => targets.includes(r.archiveId))) return "here";
  return on.length ? "other" : "free";
}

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
}
/** Регистратор с камерами: свой адрес есть только у него. */
export interface Recorder {
  uid: string;
  name: string;
  ip: string;
}
export function channelOf({ properties: { videoChannel, ch } }: Unit): string {
  const v = videoChannel ?? ch;
  return typeof v === "number" || typeof v === "string" ? String(v) : "";
}

export function lineOf(unit: Unit, props: Props, targets: readonly string[]): CameraLine {
  const rows = rowsOf(props, unit);
  const row = rows.find((r) => !r.readOnly && targets.includes(r.archiveId)) ?? null;
  return {
    unit,
    props,
    rows,
    row,
    archiveId: row?.archiveId ?? targets[0] ?? "",
  };
}
