import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown, type Draft } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";

/** Режимы основного хранилища. */
export const MODES = ["none", "always", "motion", "sched", "replica"] as const;
type Mode = (typeof MODES)[number];
const isMode = (v: string): v is Mode => MODES.some((m) => m === v);

export interface Record {
  archiveId: string;
  mode: string;
  /** "" — расписания нет */
  scheduleId: string;
  /** По расписанию пишет и в дополнительное хранилище */
  bySchedule?: boolean;
}
/** Запись камеры в основное хранилище. */
export function recordOf(camera: Unit, draft: Draft | undefined): Record {
  const get = (name: string) => {
    const v = shown(camera, draft, ["properties", name]);
    return typeof v === "string" ? v : "";
  };
  const archiveId = get("archiveId");
  const extra = shown(camera, draft, ["properties", "extraArchives"]);
  return {
    archiveId,
    mode: archiveId ? get("recordMode") || "none" : "none",
    scheduleId: get("recordScheduleId"),
    bySchedule: Array.isArray(extra) && extra.some((x: { recordMode?: unknown }) => x.recordMode === "sched"),
  };
}

/** Режим записи для отбора и подписи; «none» с хранилищем — «Только по правилу». */
export const shownMode = ({ archiveId, mode }: Record) => (archiveId && mode === "none" ? "byRule" : mode);

/** Общее значение; разные — null. */
export function common<T>(values: readonly T[]): T | null {
  const [first] = values;
  return first !== undefined && values.every((v) => v === first) ? first : null;
}

/** Правки камеры: другое хранилище. Сняли — записи нет, задали впервые — пишет всегда, «Только по правилу» остаётся. */
export function archiveEdits({ archiveId: was, mode }: Omit<Record, "scheduleId">, archiveId: string) {
  if (!archiveId) return { archiveId: undefined, recordMode: "none", replicaFrom: undefined };
  return { archiveId, ...(!was && mode === "none" && { recordMode: "always" }) };
}

/** Правки камеры: другой режим. Нужно хранилище или расписание — первое из тех, что есть. */
export function modeEdits(
  { archiveId, scheduleId, bySchedule }: Record,
  mode: string,
  first: string | undefined,
  schedule: string | undefined,
  /** «none» здесь — «Только по правилу»: хранилище нужно и ему */
  byRule = false,
) {
  return {
    recordMode: mode,
    ...(mode !== "replica" && { replicaFrom: undefined }),
    ...((mode !== "none" || byRule) && !archiveId && first !== undefined && { archiveId: first }),
    ...(mode === "sched" && !scheduleId && { recordScheduleId: schedule }),
    ...(mode !== "sched" && !bySchedule && { recordScheduleId: undefined }),
  };
}

export function useModeText() {
  const t = useT();
  return (mode: string) => {
    if (mode === "backup") return t("rec.mode.backup");
    if (mode === "byRule") return t("scam.byRule");
    return isMode(mode) ? t(mode === "none" ? "ips.notRecorded" : `rec.mode.${mode}`) : mode;
  };
}
