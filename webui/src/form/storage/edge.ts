import type { Unit } from "../../core/api/gen/contract.schemas";

export const FRAME_SKIPS = ["none", "keyframes", "20", "30", "60", "120", "240"] as const;
export type FrameSkip = (typeof FRAME_SKIPS)[number];

/** Как сервер забирает записи со встроенного хранилища. */
export interface Replication {
  all: boolean;
  archiveId: string | null;
  speedLimitMbps: number;
  frameSkip: FrameSkip;
  excluded: readonly string[];
}
export function replicationOf(value: unknown): Replication {
  const r = (value ?? {}) as Record<string, unknown>;
  return {
    all: r["mode"] === "all",
    archiveId: typeof r["archiveId"] === "string" ? r["archiveId"] : null,
    speedLimitMbps: Number(r["speedLimitMbps"] ?? 0),
    frameSkip: FRAME_SKIPS.find((f) => f === r["frameSkip"]) ?? "none",
    excluded: Array.isArray(r["excludedCameras"]) ? (r["excludedCameras"] as string[]) : [],
  };
}

export interface Gap {
  cameraId?: string;
  from: string;
  to: string;
  result: "queued" | "done" | "lost";
}
/** Что с репликацией сейчас: даёт сервер. */
interface ReplicationStatus {
  state?: string;
  timeLeftSec?: number | null;
  lastTransferAt?: string | null;
  nextTransferAt?: string | null;
  bytesToday?: number;
  /** Нет — система историю пропусков не ведёт: о пропусках экран молчит. [] — пропусков нет. */
  gaps?: Gap[] | undefined;
}
const gapsOf = (v: unknown): Gap[] | undefined => (Array.isArray(v) ? (v as Gap[]) : undefined);

/** Состояние хранилища или одной камеры регистратора; null — сервер не сообщает. */
export function statusOf(edge: Unit, cameraId?: string): ReplicationStatus | null {
  const status = edge.status?.observed?.["replicationStatus"] as Record<string, unknown> | undefined;
  if (!status || typeof status !== "object") return null;
  const cameras = Array.isArray(status["cameras"]) ? (status["cameras"] as Record<string, unknown>[]) : [];
  const own = cameras.find((c) => c["cameraId"] === cameraId);
  const gaps = gapsOf((own ?? status)["gaps"])?.filter((g) => !cameraId || !g.cameraId || g.cameraId === cameraId);
  return { ...status, ...own, gaps };
}

export const EDGE_STATES = { off: "off", waiting: "wait", planned: "plan", running: "run", ok: "ok" } as const;
export type EdgeState = keyof typeof EDGE_STATES;
/** Состояние на экране: репликация выключена, но есть правила — ждёт их. null — сервер ничего не забирает. */
export function edgeState(status: ReplicationStatus | null, rules: number): EdgeState | null {
  const state = status?.state;
  if (state === "off") return rules ? "planned" : null;
  return state !== undefined && state in EDGE_STATES ? (state as EdgeState) : null;
}

/** Сервер забирает записи камеры, но истории пропусков не ведёт: сказать «пропусков нет» нельзя. */
export function gapsUnknown(edge: Unit, cameraId: string, onRecorder: boolean, rules: number): boolean {
  const status = statusOf(edge, onRecorder ? cameraId : undefined);
  return edgeState(status, rules) !== null && status?.gaps === undefined;
}

export const OVERVIEW = ["lost", "wait", "run", "plan", "ok", "out", "off"] as const;
export type Overview = (typeof OVERVIEW)[number];
const FROM_STATE: Record<EdgeState, Overview> = {
  off: "off",
  waiting: "wait",
  planned: "plan",
  running: "run",
  ok: "ok",
};
/** Камера в общем списке встроенных хранилищ: сначала то, что требует внимания. */
export function overviewState(edge: Unit, cameraId: string, onRecorder: boolean, rules: number): Overview {
  const { all, excluded } = replicationOf(edge.properties["replication"]);
  if (onRecorder && all && excluded.includes(cameraId) && !rules) return "out";
  const status = statusOf(edge, onRecorder ? cameraId : undefined);
  const state = edgeState(status, rules);
  if (!state) return "off";
  if (status?.gaps?.some((g) => g.result === "lost")) return "lost";
  return FROM_STATE[state];
}
