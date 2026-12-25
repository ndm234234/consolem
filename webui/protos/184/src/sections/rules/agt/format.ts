import type { MessageKey } from "../../../core/i18n/languages";
import type { AgtWork, CliSessionState, WorkState } from "./types";

type Translator = (key: MessageKey, values?: Record<string, string | number>) => string;

export function formatDuration(t: Translator, seconds: number): string {
  const s = seconds || 0;
  if (s >= 3600) {
    const hrs = (s / 3600).toFixed(1).replace(".", ",");
    return t("agt.unit.hr", { n: hrs });
  }
  return t("agt.unit.min", { n: Math.round(s / 60) });
}

export function formatTokens(t: Translator, value: number): string {
  const n = value || 0;
  if (n >= 1_000_000) return t("agt.unit.m", { n: (n / 1_000_000).toFixed(1).replace(".", ",") });
  if (n >= 1_000) return t("agt.unit.k", { n: Math.round(n / 1_000) });
  return String(n);
}

export function formatTokensShort(value: number): string {
  const n = Math.max(0, value || 0);
  if (n >= 1_000_000) return `${Number((n / 1_000_000).toFixed(1))}M`;
  if (n >= 100_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${Number((n / 1_000).toFixed(1))}k`;
  return String(Math.round(n));
}

export function formatTimeHHMM(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatPct(ratio: number): string {
  return `${Math.round((ratio || 0) * 100)}%`;
}

export function isClosedWork(work: AgtWork): boolean {
  return (
    work.state === "closed" ||
    work.state === "final" ||
    work.state === "done" ||
    work.state === "cancelled" ||
    work.state === "rejected"
  );
}

const WORK_STATE_KEYS: Readonly<Record<WorkState, MessageKey>> = {
  running: "agt.state.running",
  idle: "agt.state.idle",
  waiting: "agt.state.waiting",
  paused: "agt.state.paused",
  queued: "agt.state.queued",
  done: "agt.state.done",
  closed: "agt.state.closed",
  final: "agt.state.final",
  rejected: "agt.state.rejected",
  cancelled: "agt.state.cancelled",
};

export function workStateKey(state: string | undefined): MessageKey {
  if (!state) return "agt.state.queued";
  if (state === "planned") return "agt.state.planned";
  if (state === "skipped") return "agt.state.skipped";
  if (state === "failed" || state === "error") return "agt.state.rejected";
  return (WORK_STATE_KEYS as Readonly<Record<string, MessageKey>>)[state] ?? "agt.state.queued";
}

const CLI_STATE_KEYS: Readonly<Record<CliSessionState, MessageKey>> = {
  waking: "agt.cli.state.waking",
  waiting_account: "agt.cli.state.waiting_account",
  idle: "agt.cli.state.idle",
  running: "agt.cli.state.running",
  interrupting: "agt.cli.state.interrupting",
  waiting_answer: "agt.cli.state.waiting_answer",
  failed: "agt.cli.state.failed",
  closed: "agt.cli.state.closed",
};

export function cliStateKey(state: string | undefined): MessageKey {
  if (!state) return "agt.cli.state.idle";
  return (CLI_STATE_KEYS as Readonly<Record<string, MessageKey>>)[state] ?? "agt.cli.state.idle";
}

export function cliStateTone(state: string | undefined): "ok" | "warn" | "err" | "accent" | "" {
  if (state === "idle") return "ok";
  if (state === "running" || state === "waking") return "accent";
  if (state === "waiting_answer" || state === "waiting_account" || state === "interrupting") return "warn";
  if (state === "failed") return "err";
  return "";
}
