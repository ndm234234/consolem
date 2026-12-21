import type { Unit } from "../../core/api/gen/contract.schemas";
import { same } from "../../core/draft/draft";
import type { MessageKey } from "../../core/i18n/languages";

export const RECORD_MODES = ["none", "always", "motion", "sched", "replica", "backup"] as const;
export type RecordMode = (typeof RECORD_MODES)[number];
export const isRecordMode = (v: unknown): v is RecordMode => RECORD_MODES.some((m) => m === v);

/** Режим записи в хранилище словами. Камера привязана, а режим «none» — пишет только по правилу. */
export const modeName = (mode: RecordMode): MessageKey => (mode === "none" ? "scam.byRule" : `rec.mode.${mode}`);
/** Режимы хранилища и «Только по правилу». В резерв правило не пишет: хранилищу с одним резервом режим не нужен. */
export const withRule = (modes: RecordMode[]): RecordMode[] =>
  modes.some((m) => m !== "backup") ? [...modes.filter((m) => m !== "none"), "none"] : modes;

/** Настройка записи в одно хранилище. */
interface Settings {
  archiveId: string;
  recordMode: RecordMode;
  stream?: string;
  /** Откуда забирать; нет — со встроенного хранилища */
  replicaFrom?: string;
  replicaOnDemand?: boolean;
  retentionDays?: number;
  minDepthDays?: number;
  preRecordSec?: number;
  decimation?: unknown;
  /** Метки серверов; только у дополнительных хранилищ */
  labels?: string[];
}
/** Что с записью сейчас: даёт сервер. */
interface RecordState {
  state?: string;
  reason?: string;
  replicaLagSec?: number;
  /** Сколько дней записи есть */
  depthDays?: number;
}
/** Строка «Хранилища и запись». Первая — основное хранилище: его настройки — свойства самой камеры. */
export interface Row extends Settings {
  main: boolean;
  /** Хранилище работает со всеми камерами сервера: у камеры его не меняют */
  readOnly: boolean;
  now: RecordState;
}
export type Props = Record<string, unknown>;

const OWN = [
  "archiveId",
  "recordMode",
  "stream",
  "replicaFrom",
  "replicaOnDemand",
  "retentionDays",
  "minDepthDays",
  "preRecordSec",
  "decimation",
] as const;
const EXTRA = [...OWN, "labels"] as const;
/** Свойства камеры, которые меняет раздел. */
export const RECORD_PROPS: readonly string[] = [...OWN, "extraArchives", "recordScheduleId", "audioDeviceId"];

function pickSettings(from: Props, keys: readonly string[]): Settings {
  const set = Object.fromEntries(
    keys.flatMap((k) => (from[k] === null || from[k] === undefined ? [] : [[k, from[k]]])),
  );
  const { archiveId, recordMode: mode } = set;
  return {
    ...set,
    archiveId: typeof archiveId === "string" ? archiveId : "",
    recordMode: isRecordMode(mode) ? mode : "none",
  };
}
const extraOf = (props: Props) => (Array.isArray(props["extraArchives"]) ? (props["extraArchives"] as Props[]) : []);
const writable = (props: Props) => extraOf(props).filter((x) => x["readOnly"] !== true);

/** Строки камеры: настройки — с черновиком, состояние — с сервера. */
export function rowsOf(props: Props, unit: Pick<Unit, "properties" | "status">): Row[] {
  const server = extraOf(unit.properties);
  const observed = (unit.status?.observed ?? {}) as Props;
  const rows: Row[] = [];
  if (props["archiveId"])
    rows.push({
      ...pickSettings(props, OWN),
      main: true,
      readOnly: false,
      // Состояние записи камеры — до «Применить» то же, что сейчас, и при другом хранилище, как в старой
      now: {
        state: observed["recordState"],
        reason: observed["recordReason"],
        replicaLagSec: observed["replicaLagSec"],
        depthDays: observed["depthDays"] ?? unit.properties["depthDays"],
      } as RecordState,
    });
  for (const x of [...writable(props), ...server.filter((s) => s["readOnly"] === true)])
    rows.push({
      ...pickSettings(x, EXTRA),
      main: false,
      readOnly: x["readOnly"] === true,
      now: server.find((s) => s["archiveId"] === x["archiveId"]) ?? {},
    });
  return rows;
}

const settingsOf = (row: Props, keys: readonly string[]) =>
  Object.fromEntries(keys.flatMap((k) => (row[k] === undefined || row[k] === null ? [] : [[k, row[k]]])));

/** Строки → свойства камеры. Хранилищ нет — записи нет, остальные настройки камеры остаются. */
export function toProps(rows: readonly Row[], unit: Pick<Unit, "properties">): Props {
  const main = rows.find((r) => r.main);
  const own: Props = main
    ? Object.fromEntries(OWN.map((k) => [k, main[k]]))
    : { archiveId: undefined, recordMode: "none", replicaFrom: undefined, replicaOnDemand: undefined };
  const extra = rows.filter((r) => !r.main && !r.readOnly).map((r) => settingsOf({ ...r }, EXTRA));
  const before = writable(unit.properties).map((x) => settingsOf(x, EXTRA));
  // Сервер отдаёт строки и с состоянием: не изменились — пишем, как пришло, и правки нет
  return { ...own, extraArchives: same(extra, before) ? unit.properties["extraArchives"] : extra };
}

/** Что известно о хранилищах и камере. */
export interface Context {
  /** У камеры или её регистратора есть встроенное хранилище */
  hasEdge: boolean;
  mainStream: string;
  /** Из этого хранилища можно забирать */
  isSource: (archiveId: string) => boolean;
  /** Режимы записи, которые умеет хранилище */
  modes: (archiveId: string) => RecordMode[];
}
/** Встроенное хранилище как источник. */
export const EDGE = "";

const modesOf = (row: Row, context: Context) => context.modes(row.archiveId).filter((m) => !row.main || m !== "backup");
export const modeChoices = modesOf;

/** Откуда строка может забирать. Источник, который сам забирает у этой строки, не годится: был бы круг. */
export function sourcesOf(rows: readonly Row[], row: Row, { hasEdge, isSource }: Context): string[] {
  const leadsHere = (from: string) => {
    const seen = new Set<string>();
    for (let at: string | undefined = from; at && !seen.has(at); at = sourceOf(rows, at)) {
      if (at === row.archiveId) return true;
      seen.add(at);
    }
    return false;
  };
  const others = rows.map((r) => r.archiveId).filter((id) => id !== row.archiveId && isSource(id) && !leadsHere(id));
  return hasEdge ? [EDGE, ...others] : others;
}
const sourceOf = (rows: readonly Row[], id: string) =>
  rows.find((r) => r.archiveId === id && r.recordMode === "replica")?.replicaFrom;

/** Поток строки «Репликация»: со встроенного — основной, из хранилища — тот, что там. */
export function replicaStream(rows: readonly Row[], row: Row, { mainStream }: Context): string {
  if (!row.replicaFrom) return mainStream;
  const source = rows.find((r) => r.archiveId === row.replicaFrom);
  return (source ? source.stream : row.stream) ?? mainStream;
}

/** После правки: источник и поток репликации — из тех, что можно. */
function settle(rows: readonly Row[], context: Context): Row[] {
  const sourced = rows.map((row): Row => {
    const { replicaFrom, replicaOnDemand, ...rest } = row;
    if (row.readOnly) return row;
    if (row.recordMode !== "replica") return rest;
    const can = sourcesOf(rows, row, context);
    const source = can.length && !can.includes(replicaFrom ?? EDGE) ? can[0] : replicaFrom;
    return source ? { ...rest, replicaFrom: source, ...(replicaOnDemand && { replicaOnDemand }) } : rest;
  });
  return sourced.map((row) => {
    if (row.readOnly || row.recordMode !== "replica") return row;
    const stream = replicaStream(sourced, row, context);
    return (row.stream ?? context.mainStream) === stream ? row : { ...row, stream };
  });
}

export type Change = { [K in keyof Settings]?: Settings[K] | undefined };
export function changeRow(rows: readonly Row[], archiveId: string, change: Change, context: Context): Row[] {
  const { archiveId: to } = change;
  const next = rows.map((row): Row => {
    // Забирали из прежнего хранилища — забирают из нового: иначе источником молча стала бы карта памяти
    if (row.archiveId !== archiveId)
      return to && !row.readOnly && row.replicaFrom === archiveId && context.isSource(to)
        ? { ...row, replicaFrom: to }
        : row;
    const entries = Object.entries({ ...row, ...change }).filter(([, v]) => v !== undefined);
    const changed = Object.fromEntries(entries) as unknown as Row;
    const modes = modesOf(changed, context);
    // Новое хранилище может не уметь прежний режим
    return change.archiveId && !modes.includes(changed.recordMode)
      ? { ...changed, recordMode: modes[0] ?? "none" }
      : changed;
  });
  return settle(next, context);
}

/** Привязать хранилище: основного ещё нет и хранилище им годится — основным. */
export function addRow(rows: readonly Row[], archiveId: string, context: Context): Row[] {
  const modes = context.modes(archiveId);
  const main = !rows.some((r) => r.main) && modes.some((m) => m !== "backup");
  const row: Row = {
    archiveId,
    recordMode: modes.find((m) => !main || m !== "backup") ?? "always",
    main,
    readOnly: false,
    now: {},
  };
  return settle(main ? [row, ...rows] : [...rows, { ...row, stream: context.mainStream }], context);
}

/** Отвязать хранилище: отвязали основное — основным станет следующее, кроме резерва. */
export function dropRow(rows: readonly Row[], archiveId: string, context: Context): Row[] {
  const left = rows.filter((r) => r.archiveId !== archiveId);
  const was = rows.find((r) => r.main);
  const next = left.find((r) => !r.readOnly && r.recordMode !== "backup");
  if (was?.archiveId !== archiveId || !next) return settle(left, context);
  const main: Row = {
    ...next,
    main: true,
    // Предзапись камеры остаётся, если у строки нет своей
    ...(next.preRecordSec === undefined && was.preRecordSec !== undefined && { preRecordSec: was.preRecordSec }),
  };
  return settle([main, ...left.filter((r) => r !== next)], context);
}

/** Режим записи камеры в хранилище: "none" — отвязать, новое хранилище — привязать. */
export function setMode(rows: readonly Row[], archiveId: string, mode: RecordMode, context: Context): Row[] {
  if (mode === "none") return dropRow(rows, archiveId, context);
  const bound = rows.some((r) => r.archiveId === archiveId) ? rows : addRow(rows, archiveId, context);
  return changeRow(bound, archiveId, { recordMode: mode }, context);
}
