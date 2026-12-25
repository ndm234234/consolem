import { useQuery } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { ifMatch } from "../../../core/api/request";
import { request } from "../../../core/api/send";
import { embedded } from "../../../core/place/place";
import { uuid } from "../../../core/uuid";
import rawDemo from "./demoData.json";
import {
  allowedKindsFor,
  catalogModelsFor,
  defaultEngineFor,
  mergeUniqueModels,
  normalizeEngineFor,
  normalizeKindFor,
} from "./modelCatalog";
import type {
  AgtCliSession,
  AgtKpiRow,
  AgtOverviewData,
  AgtQuestion,
  AgtWork,
  AgtWorkRun,
  AgtWorkStep,
  AiAccount,
  AiAccountInput,
  AiAccountKind,
  AiAccountModelsResult,
  AiAccountProbeResult,
  AiAccountState,
  AiAccountUsage,
  AiAuthMethod,
  AiCliLoginStartResult,
  AiCliLoginState,
  AiCliLoginStatus,
  AiEngine,
  AiQuotaSource,
  AiVendor,
  AssistantConfig,
  AssistantConfigInput,
  CliFeedItem,
  CliPtyChunk,
  CliSessionState,
  ClusterServerOption,
  GitAccessLevel,
  GitAccount,
  GitAccountInput,
  GitAccountTestResult,
  GitAuthKind,
  GitProtocol,
  InferModelOption,
  MailAccount,
  MailAccountInput,
  MailAuthMode,
  MailOAuthPollResult,
  MailOAuthPollStatus,
  MailOAuthProvider,
  MailOAuthStartResult,
  MailProvider,
  MailTestResult,
  SkillFileDetail,
  WorkState,
} from "./types";

const STORAGE_KEY = "consolem.proto184.agt.v1";

const VALID_VENDORS = new Set<AiVendor>(["anthropic", "openai", "google", "minimax", "openrouter", "infer", "custom"]);
const VALID_AI_KINDS = new Set<AiAccountKind>(["oauth_cli", "api_key", "infer"]);
const VALID_ENGINES = new Set<AiEngine>(["api", "claude", "codex", "agy", "gemini", "infer", "custom"]);
const VALID_AI_STATES = new Set<AiAccountState>(["ready", "busy", "cooldown", "drain", "disabled"]);
const VALID_QUOTA_SOURCES = new Set<AiQuotaSource>(["provider", "daily_limit", "monthly_limit", ""]);
const VALID_GIT_ACCESS = new Set<GitAccessLevel>(["read", "write_branch", "push_main"]);
const VALID_MAIL_PROVIDERS = new Set<MailProvider>(["microsoft", "yandex", "gmail", "imap"]);
const VALID_MAIL_POLL_STATUS = new Set<MailOAuthPollStatus>(["pending", "authorized", "expired", "denied", "error"]);

interface DemoSnapshot {
  overview: AgtOverviewData;
  assistantConfig: AssistantConfig;
  inferModels: InferModelOption[];
  aiAccounts: AiAccount[];
  gitAccounts: GitAccount[];
  mailAccounts: MailAccount[];
  skillFiles: SkillFileDetail[];
  answeredLog: string[];
}

function defaultSnapshot(): DemoSnapshot {
  const base = structuredClone(rawDemo) as unknown as Omit<DemoSnapshot, "answeredLog">;
  return {
    ...base,
    aiAccounts: base.aiAccounts.map(normalizeAiAccount),
    gitAccounts: base.gitAccounts.map(normalizeGitAccount),
    mailAccounts: Array.isArray(base.mailAccounts) ? base.mailAccounts.map(normalizeMailAccount) : [],
    skillFiles: Array.isArray(base.skillFiles) ? base.skillFiles : [],
    answeredLog: [],
  };
}

function loadSnapshot(): DemoSnapshot {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSnapshot();
    const parsed = JSON.parse(raw) as Partial<DemoSnapshot>;
    if (!parsed.overview || !parsed.assistantConfig || !Array.isArray(parsed.aiAccounts)) {
      return defaultSnapshot();
    }
    const base = defaultSnapshot();
    return {
      overview: parsed.overview,
      assistantConfig: parsed.assistantConfig,
      inferModels: Array.isArray(parsed.inferModels) ? parsed.inferModels : base.inferModels,
      aiAccounts: parsed.aiAccounts.map(normalizeAiAccount),
      gitAccounts: Array.isArray(parsed.gitAccounts) ? parsed.gitAccounts.map(normalizeGitAccount) : base.gitAccounts,
      mailAccounts: Array.isArray(parsed.mailAccounts)
        ? parsed.mailAccounts.map(normalizeMailAccount)
        : base.mailAccounts,
      skillFiles: Array.isArray(parsed.skillFiles) ? parsed.skillFiles : base.skillFiles,
      answeredLog: Array.isArray(parsed.answeredLog) ? parsed.answeredLog : [],
    };
  } catch {
    return defaultSnapshot();
  }
}

function saveSnapshot(snap: DemoSnapshot) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const demoStore = createStore<DemoSnapshot>(() => loadSnapshot());

function mutateDemo(fn: (s: DemoSnapshot) => DemoSnapshot): DemoSnapshot {
  const next = fn(demoStore.getState());
  demoStore.setState(next, true);
  saveSnapshot(next);
  return next;
}

export function useDemoSnapshot(): DemoSnapshot {
  return useStore(demoStore, (s) => s);
}

export const isDemoMode = (): boolean => embedded();

function computeAccountState(acc: Pick<AiAccount, "enabled" | "drain" | "in_flight" | "last_error">): AiAccountState {
  if (!acc.enabled) return "disabled";
  if (acc.drain) return "drain";
  if (acc.last_error.includes("429")) return "cooldown";
  if (acc.in_flight > 0) return "busy";
  return "ready";
}

function shortHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function assistantSourceSummary(snap: DemoSnapshot): string {
  const cfg = snap.assistantConfig;
  if (cfg.source_kind === "infer") {
    const m = snap.inferModels.find((x) => x.id === cfg.model_id);
    return `infer:${cfg.model_id ?? ""}${m ? ` (${m.model})` : ""}`;
  }
  const acc = snap.aiAccounts.find((x) => x.name === cfg.account_id);
  const model = cfg.default_model || acc?.default_model || "";
  return `${cfg.account_id ?? ""}${model ? ` · ${model}` : ""}`;
}

async function requestWithFallback<T>(
  method: string,
  primaryPath: string,
  fallbackPath: string | null,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  try {
    const res = await request(method, primaryPath, body, headers);
    return res.body as T;
  } catch (err) {
    if (!fallbackPath) throw err;
    const res = await request(method, fallbackPath, body, headers);
    return res.body as T;
  }
}

type JsonObj = Record<string, unknown>;

function isObj(v: unknown): v is JsonObj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asStrList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function asStrMap(v: unknown): Record<string, string> {
  if (!isObj(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    const key = k.trim();
    if (!key) continue;
    if (typeof val === "string") out[key] = val;
    else if (typeof val === "number" || typeof val === "boolean") out[key] = String(val);
  }
  return out;
}

const VALID_WORK_STATES = new Set<WorkState>([
  "running",
  "idle",
  "waiting",
  "paused",
  "queued",
  "done",
  "closed",
  "final",
  "rejected",
  "cancelled",
]);

function normalizeWorkState(v: unknown): WorkState {
  const s = asStr(v).trim();
  if (s === "failed" || s === "error") return "rejected";
  if (VALID_WORK_STATES.has(s as WorkState)) return s as WorkState;
  return "queued";
}

const VALID_CLI_STATES = new Set<CliSessionState>([
  "waking",
  "waiting_account",
  "idle",
  "running",
  "interrupting",
  "waiting_answer",
  "failed",
  "closed",
]);

function normalizeCliState(v: unknown): CliSessionState {
  const s = asStr(v).trim();
  return VALID_CLI_STATES.has(s as CliSessionState) ? (s as CliSessionState) : "idle";
}

function numericSuffix(id: string): number {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
}

function normalizeWorks(rawList: unknown, cliSessions: readonly AgtCliSession[] = []): AgtWork[] {
  if (!Array.isArray(rawList)) return [];
  const sessionIds = new Set<string>();
  const sessionWorkUids = new Set<string>();
  for (const s of cliSessions) {
    if (s.id) sessionIds.add(s.id);
    if (s.work_uid) sessionWorkUids.add(s.work_uid);
  }
  const matchesSession = (id: string, uid: string): boolean =>
    (id !== "" && (sessionIds.has(id) || sessionWorkUids.has(id))) ||
    (uid !== "" && (sessionIds.has(uid) || sessionWorkUids.has(uid)));

  interface ParsedRow {
    work: AgtWork;
    parentId: string | null;
    checker?: string;
    writer_sees?: string;
  }
  const parsed: ParsedRow[] = [];
  for (const raw of rawList) {
    if (!isObj(raw)) continue;
    const hasProps = isObj(raw.properties);
    const props: JsonObj = isObj(raw.properties) ? raw.properties : raw;
    const statusObj = isObj(raw.status) ? raw.status : null;
    const obs = statusObj && isObj(statusObj.observed) ? statusObj.observed : null;
    const uid = asStr(raw.uid) || asStr(props.uid) || `job.works:${asStr(props.id)}`;
    const id = asStr(props.id) || uid.replace(/^job\.works:/, "");
    const name = asStr(raw.name) || asStr(props.name) || id;
    const kind = hasProps ? asStr(props.kind) || asStr(raw.kind) : asStr(raw.kind) || asStr(props.kind);
    const state = normalizeWorkState(props.state ?? raw.state);
    const parentId = asStr(raw.parentId) || asStr(props.parent_id) || null;
    const existingSteps: AgtWorkStep[] = Array.isArray(raw.steps)
      ? (raw.steps as unknown[]).filter(isObj).map((st) => {
          const stProps = isObj(st.properties) ? st.properties : st;
          const stUid = asStr(st.uid) || asStr(stProps.uid) || asStr(stProps.id) || asStr(st.id);
          const stId = asStr(stProps.id) || asStr(st.id) || stUid;
          const stKind = asStr(stProps.kind) || asStr(st.kind);
          const stSummary = asStr(stProps.summary) || asStr(st.summary);
          const stNow = asStr(stProps.now) || asStr(st.now);
          const stChecker = asStr(stProps.checker) || asStr(st.checker);
          const stWriterSees = asStr(stProps.writer_sees) || asStr(st.writer_sees);
          const stCliEngine = asStr(stProps.cli_engine) || asStr(st.cli_engine);
          const stCliModel = asStr(stProps.cli_model) || asStr(st.cli_model);
          const stEvidenceKey = asStr(stProps.evidence_key) || asStr(st.evidence_key);
          const stHasCli =
            Boolean(stProps.has_cli ?? st.has_cli) || stKind.startsWith("cli.") || matchesSession(stId, stUid);
          return {
            uid: stUid,
            id: stId,
            name: asStr(st.name) || asStr(stProps.name) || stId,
            kind: stKind,
            state: normalizeWorkState(stProps.state ?? st.state),
            ...(stSummary ? { summary: stSummary } : {}),
            ...(stNow ? { now: stNow } : {}),
            ...(stChecker ? { checker: stChecker } : {}),
            ...(stWriterSees ? { writer_sees: stWriterSees } : {}),
            ...(stHasCli ? { has_cli: true } : {}),
            ...(stCliEngine ? { cli_engine: stCliEngine } : {}),
            ...(stCliModel ? { cli_model: stCliModel } : {}),
            ...(stEvidenceKey ? { evidence_key: stEvidenceKey } : {}),
          };
        })
      : [];
    const subject = asStr(props.subject);
    const summary = asStr(props.summary);
    const now = asStr(obs?.now ?? props.now);
    const next = asStr(obs?.next ?? props.next);
    const scenario = asStr(props.scenario);
    const scenarioStep = asStr(props.scenario_step);
    const scenarioSteps = Array.isArray(props.scenario_steps) ? asStrList(props.scenario_steps) : undefined;
    const createdBy = asStr(props.created_by);
    const cliEngine = asStr(props.cli_engine) || asStr(raw.cli_engine);
    const cliModel = asStr(props.cli_model) || asStr(raw.cli_model);
    const evidenceKey = asStr(props.evidence_key) || asStr(raw.evidence_key);
    const hasCli = Boolean(props.has_cli ?? raw.has_cli) || kind.startsWith("cli.") || matchesSession(id, uid);
    const work: AgtWork = {
      uid,
      id,
      name,
      kind,
      state,
      ...(subject ? { subject } : {}),
      ...(summary ? { summary } : {}),
      ...(now ? { now } : {}),
      ...(next ? { next } : {}),
      ...(scenario ? { scenario } : {}),
      ...(scenarioStep ? { scenario_step: scenarioStep } : {}),
      ...(props.scenario_at !== undefined ? { scenario_at: asNum(props.scenario_at) } : {}),
      ...(scenarioSteps ? { scenario_steps: scenarioSteps } : {}),
      ...(createdBy ? { created_by: createdBy } : {}),
      ...(props.ended_attempts !== undefined ? { ended_attempts: asNum(props.ended_attempts) } : {}),
      ...(props.closed_at !== undefined ? { closed_at: asNum(props.closed_at) } : {}),
      ...(props.human_intervened !== undefined ? { human_intervened: Boolean(props.human_intervened) } : {}),
      ...(hasCli ? { has_cli: true } : {}),
      ...(cliEngine ? { cli_engine: cliEngine } : {}),
      ...(cliModel ? { cli_model: cliModel } : {}),
      ...(evidenceKey ? { evidence_key: evidenceKey } : {}),
      steps: existingSteps,
    };
    parsed.push({
      work,
      parentId,
      ...(asStr(props.checker) ? { checker: asStr(props.checker) } : {}),
      ...(asStr(props.writer_sees) ? { writer_sees: asStr(props.writer_sees) } : {}),
    });
  }

  const byUid = new Map<string, AgtWork>();
  for (const p of parsed) {
    if (!p.parentId) byUid.set(p.work.uid, p.work);
  }
  const orphans: AgtWork[] = [];
  for (const p of parsed) {
    if (!p.parentId) continue;
    const parent = byUid.get(p.parentId);
    if (parent) {
      const step: AgtWorkStep = {
        uid: p.work.uid,
        id: p.work.id,
        name: p.work.name,
        kind: p.work.kind,
        state: p.work.state,
        ...(p.work.summary ? { summary: p.work.summary } : {}),
        ...(p.work.now ? { now: p.work.now } : {}),
        ...(p.checker ? { checker: p.checker } : {}),
        ...(p.writer_sees ? { writer_sees: p.writer_sees } : {}),
        ...(p.work.has_cli ? { has_cli: true } : {}),
        ...(p.work.cli_engine ? { cli_engine: p.work.cli_engine } : {}),
        ...(p.work.cli_model ? { cli_model: p.work.cli_model } : {}),
        ...(p.work.evidence_key ? { evidence_key: p.work.evidence_key } : {}),
      };
      parent.steps.push(step);
    } else {
      orphans.push(p.work);
    }
  }
  for (const w of byUid.values()) {
    if (w.steps.length > 1) {
      w.steps.sort((a, b) => numericSuffix(a.id) - numericSuffix(b.id));
    }
  }
  return [...byUid.values(), ...orphans];
}

function normalizeRuns(rawList: unknown): AgtWorkRun[] {
  if (!Array.isArray(rawList)) return [];
  const out: AgtWorkRun[] = [];
  for (const raw of rawList) {
    if (!isObj(raw)) continue;
    const props = isObj(raw.properties) ? raw.properties : raw;
    const uid = asStr(raw.uid) || asStr(props.uid) || asStr(props.id);
    const workId = asStr(props.work_id) || asStr(props.work) || asStr(raw.work_id);
    const name = asStr(raw.name) || asStr(props.name) || asStr(props.id);
    const doing = asStr(props.doing);
    const task = asStr(props.task);
    const model = asStr(props.model);
    const budget = asStr(props.budget);
    out.push({
      uid,
      work_id: workId,
      name,
      executor: asStr(props.executor),
      status: normalizeWorkState(props.status ?? props.state),
      ...(doing ? { doing } : {}),
      ...(task ? { task } : {}),
      ...(model ? { model } : {}),
      ...(budget ? { budget } : {}),
      used_tokens: asNum(props.used_tokens),
      turn_count: asNum(props.turn_count),
      live_events: asNum(props.live_events),
    });
  }
  return out;
}

function normalizeKpis(rawList: unknown): AgtKpiRow[] {
  if (!Array.isArray(rawList)) return [];
  const out: AgtKpiRow[] = [];
  for (const raw of rawList) {
    if (!isObj(raw)) continue;
    const props = isObj(raw.properties) ? raw.properties : raw;
    const workId = asStr(props.work_id) || asStr(props.work) || asStr(raw.work_id) || asStr(raw.id);
    const uid = asStr(raw.uid) || `agt.issue_kpi:${workId}`;
    const name = asStr(raw.name) || asStr(props.name) || workId;
    out.push({
      uid,
      work_id: workId,
      name,
      route: asStr(props.route),
      human_stops: asNum(props.human_stops),
      human_wait_s: asNum(props.human_wait_s),
      override_rate: asNum(props.override_rate),
      wall_s: asNum(props.wall_s),
      active_s: asNum(props.active_s),
      review_waves: asNum(props.review_waves),
      rejected_findings_rate: asNum(props.rejected_findings_rate),
      escaped_defects: asNum(props.escaped_defects),
      defect_origin: asStr(props.defect_origin),
      human_intervened: Boolean(props.human_intervened),
      tokens_by_stage: asStr(props.tokens_by_stage),
    });
  }
  return out;
}

function normalizeQuestions(rawList: unknown): AgtQuestion[] {
  if (!Array.isArray(rawList)) return [];
  const out: AgtQuestion[] = [];
  for (const raw of rawList) {
    if (!isObj(raw)) continue;
    const props = isObj(raw.properties) ? raw.properties : raw;
    const workId = asStr(props.work_id) || asStr(props.work);
    const workUid = asStr(props.work_uid) || (workId ? `job.works:${workId}` : "");
    const recommendation = asStr(props.recommendation);
    const why = asStr(props.why);
    const kind = asStr(props.kind);
    const questioner = asStr(props.questioner);
    const refs = asStr(props.refs);
    out.push({
      uid: asStr(raw.uid) || asStr(props.uid),
      work_uid: workUid,
      work_id: workId,
      to: asStr(props.to) === "agent" ? "agent" : "person",
      title: asStr(props.title) || asStr(raw.name),
      body: asStr(props.body),
      ...(recommendation ? { recommendation } : {}),
      ...(why ? { why } : {}),
      ...(kind ? { kind } : {}),
      ...(questioner ? { questioner } : {}),
      ...(refs ? { refs } : {}),
    });
  }
  return out;
}

function normalizeCliSession(raw: unknown): AgtCliSession | null {
  if (!isObj(raw)) return null;
  const cliSessionId = asStr(raw["cli_session_id"]);
  const id = asStr(raw["id"]) || cliSessionId;
  const engine = asStr(raw["engine"]);
  const model = asStr(raw["model"]);
  const sourceLabel = asStr(raw["source_label"]) || (model ? `${engine} · ${model}` : engine);
  const workUid = asStr(raw["work_uid"]) || asStr(raw["work"]);
  const why = asStr(raw["why"]);
  const canResume = Boolean(raw["can_resume"]) || Boolean(cliSessionId) || Boolean(engine);
  const resumedFrom = asStr(raw["resumed_from"]);
  const rawUsage = Array.isArray(raw["usage"]) ? raw["usage"] : [];
  const usage: [number, number, number] = [asNum(rawUsage[0]), asNum(rawUsage[1]), asNum(rawUsage[2])];
  const rawFeed = Array.isArray(raw["feed"]) ? raw["feed"] : [];
  const feed: CliFeedItem[] = rawFeed.filter(isObj).map((it, idx) => ({
    ...(it as unknown as CliFeedItem),
    id: asStr(it["id"]) || `${id}-f-${idx}`,
  }));
  return {
    id,
    name: asStr(raw["name"]) || id,
    role: asStr(raw["role"]),
    engine,
    ...(sourceLabel ? { source_label: sourceLabel } : {}),
    state: normalizeCliState(raw["state"]),
    ...(raw["auto"] !== undefined ? { auto: Boolean(raw["auto"]) } : {}),
    ...(raw["human"] !== undefined ? { human: Boolean(raw["human"]) } : {}),
    ...(workUid ? { work_uid: workUid } : {}),
    ...(why ? { why } : {}),
    can_resume: canResume,
    ...(resumedFrom ? { resumed_from: resumedFrom } : {}),
    usage,
    ...(raw["pty"] === true ? { pty: true } : {}),
    ...(raw["live"] === true ? { live: true } : {}),
    ...(raw["stream_cursor"] !== undefined ? { stream_cursor: asNum(raw["stream_cursor"]) } : {}),
    feed,
  };
}

function normalizeCliSessions(rawList: unknown): AgtCliSession[] {
  if (!Array.isArray(rawList)) return [];
  const out: AgtCliSession[] = [];
  for (const raw of rawList) {
    const item = normalizeCliSession(raw);
    if (item) out.push(item);
  }
  return out;
}

function normalizeAiUsage(raw: unknown): AiAccountUsage | undefined {
  if (!isObj(raw)) return undefined;
  return {
    tokens: Math.max(0, asNum(raw.tokens)),
    turns: Math.max(0, asNum(raw.turns)),
    observed_at: Math.max(0, asNum(raw.observed_at)),
  };
}

function normalizeAiAccount(raw: unknown): AiAccount {
  const o = isObj(raw) ? raw : {};
  const enabled = o.enabled === undefined ? true : Boolean(o.enabled);
  const drain = Boolean(o.drain);
  const inFlight = asNum(o.in_flight);
  const lastError = asStr(o.last_error);
  const rawState = asStr(o.state).trim();
  const state: AiAccountState =
    rawState === "available"
      ? "ready"
      : rawState === "held"
        ? "busy"
        : rawState === "draining"
          ? "drain"
          : rawState === "error" || rawState === "exhausted" || rawState === "auth_error"
            ? "cooldown"
            : VALID_AI_STATES.has(rawState as AiAccountState)
              ? (rawState as AiAccountState)
              : computeAccountState({ enabled, drain, in_flight: inFlight, last_error: lastError });
  const rawVendor = (asStr(o.vendor) || asStr(o.provider)).trim().toLowerCase();
  const rawKind = asStr(o.kind).trim().toLowerCase();
  const rawAuthMethod = asStr(o.auth_method).trim().toLowerCase();
  const inferModelId = asStr(o.infer_model_id).trim();
  const isInferAcc = rawKind === "infer" || rawAuthMethod === "infer" || rawVendor === "infer";
  const vendor: AiVendor = isInferAcc
    ? "infer"
    : VALID_VENDORS.has(rawVendor as AiVendor)
      ? (rawVendor as AiVendor)
      : "custom";
  const kind: AiAccountKind = isInferAcc
    ? "infer"
    : VALID_AI_KINDS.has(rawKind as AiAccountKind)
      ? normalizeKindFor(vendor, rawKind as AiAccountKind)
      : (allowedKindsFor(vendor)[0] ?? "oauth_cli");
  const rawEngine = asStr(o.engine).trim().toLowerCase();
  const candidateEngine: AiEngine = isInferAcc
    ? "infer"
    : rawEngine === "infer" || (rawEngine === "" && kind === "api_key")
      ? "api"
      : VALID_ENGINES.has(rawEngine as AiEngine)
        ? (rawEngine as AiEngine)
        : defaultEngineFor(vendor, kind);
  const engine: AiEngine = isInferAcc ? "infer" : normalizeEngineFor(vendor, kind, candidateEngine);
  const rawQuotaSource = asStr(o.quota_source).trim();
  const quotaSource: AiQuotaSource = VALID_QUOTA_SOURCES.has(rawQuotaSource as AiQuotaSource)
    ? (rawQuotaSource as AiQuotaSource)
    : "";
  const quota = asStr(o.quota).trim();
  const cooldownUntil = Math.max(0, asNum(o.cooldown_until));
  const usage = normalizeAiUsage(o.usage);
  const availableModels = asStrList(o.available_models);
  const authMethod: AiAuthMethod = isInferAcc
    ? "infer"
    : rawAuthMethod === "key" || rawAuthMethod === "api_key" || rawAuthMethod === "token"
      ? "key"
      : rawAuthMethod === "profile" || rawAuthMethod === "local_profile"
        ? kind === "api_key"
          ? "key"
          : "profile"
        : kind === "oauth_cli"
          ? "profile"
          : "key";
  const cliCommand = asStr(o.cli_command).trim();
  const cliArgs = asStrList(o.cli_args);
  const cliResumeArgs = asStrList(o.cli_resume_args);
  const cliLoginArgs = asStrList(o.cli_login_args);
  const cliProfileEnv = asStr(o.cli_profile_env).trim();
  const cliEnv = asStrMap(o.cli_env);
  const hasProfileBundle = Boolean(o.has_profile_bundle);
  const profileSizeBytes = Math.max(0, asNum(o.profile_size_bytes));
  const profileFilesCount = Math.max(0, asNum(o.profile_files_count));
  const profileUpdatedAt = Math.max(0, asNum(o.profile_updated_at));
  const profileUpdatedBy = asStr(o.profile_updated_by).trim();
  const version = asStr(o.version);
  return {
    name: asStr(o.name) || asStr(o.id),
    vendor,
    kind,
    engine,
    holder: asStr(o.holder),
    plan: asStr(o.plan),
    auth_method: authMethod,
    ...(inferModelId ? { infer_model_id: inferModelId } : {}),
    auth_username: asStr(o.auth_username),
    has_secret: Boolean(o.has_secret),
    has_password: Boolean(o.has_password),
    enabled,
    drain,
    max_concurrent: Math.max(1, asNum(o.max_concurrent, 1)),
    priority: asNum(o.priority, 100),
    cooldown_sec: asNum(o.cooldown_sec, 300),
    default_model: asStr(o.default_model),
    allowed_models: asStrList(o.allowed_models),
    base_url: asStr(o.base_url),
    proxy_url: asStr(o.proxy_url),
    server: (asStr(o.server) || asStr(o.node)).trim(),
    profile_dir: asStr(o.profile_dir),
    has_profile_bundle: hasProfileBundle,
    ...(profileSizeBytes > 0 ? { profile_size_bytes: profileSizeBytes } : {}),
    ...(profileFilesCount > 0 ? { profile_files_count: profileFilesCount } : {}),
    ...(profileUpdatedAt > 0 ? { profile_updated_at: profileUpdatedAt } : {}),
    ...(profileUpdatedBy ? { profile_updated_by: profileUpdatedBy } : {}),
    worker_labels: asStrList(o.worker_labels),
    daily_token_limit: asNum(o.daily_token_limit),
    monthly_token_limit: asNum(o.monthly_token_limit),
    monthly_budget_usd: asNum(o.monthly_budget_usd),
    state,
    in_flight: inFlight,
    quota_remaining: asNum(o.quota_remaining, -1),
    ...(quota ? { quota } : {}),
    ...(quotaSource ? { quota_source: quotaSource } : {}),
    ...(cooldownUntil > 0 ? { cooldown_until: cooldownUntil } : {}),
    ...(usage ? { usage } : {}),
    ...(availableModels.length > 0 ? { available_models: availableModels } : {}),
    ...(cliCommand ? { cli_command: cliCommand } : {}),
    ...(cliArgs.length > 0 ? { cli_args: cliArgs } : {}),
    ...(cliResumeArgs.length > 0 ? { cli_resume_args: cliResumeArgs } : {}),
    ...(cliLoginArgs.length > 0 ? { cli_login_args: cliLoginArgs } : {}),
    ...(cliProfileEnv ? { cli_profile_env: cliProfileEnv } : {}),
    ...(Object.keys(cliEnv).length > 0 ? { cli_env: cliEnv } : {}),
    last_error: lastError,
    ...(version ? { version } : {}),
  };
}

function normalizeGitAccount(raw: unknown): GitAccount {
  const o = isObj(raw) ? raw : {};
  const rawProto = asStr(o.protocol);
  const protocol: GitProtocol = rawProto === "local" ? "local" : rawProto === "https" ? "https" : "ssh";
  const rawAuth = asStr(o.auth_kind);
  const authKind: GitAuthKind =
    protocol === "local"
      ? "none"
      : rawAuth === "none" && protocol === "https"
        ? "none"
        : rawAuth === "pat_token" || (rawAuth === "" && protocol === "https")
          ? "pat_token"
          : "ssh_key";
  const rawAccess = asStr(o.access_level);
  const accessLevel: GitAccessLevel = VALID_GIT_ACCESS.has(rawAccess as GitAccessLevel)
    ? (rawAccess as GitAccessLevel)
    : "read";
  const version = asStr(o.version);
  return {
    name: asStr(o.name) || asStr(o.id),
    display_name: asStr(o.display_name) || asStr(o.name) || asStr(o.id),
    host: asStr(o.host),
    protocol,
    auth_kind: authKind,
    username: asStr(o.username),
    has_secret: Boolean(o.has_secret),
    fingerprint: asStr(o.fingerprint),
    public_key: asStr(o.public_key),
    known_hosts: asStr(o.known_hosts),
    scope_repos: asStrList(o.scope_repos),
    access_level: accessLevel,
    author_name: asStr(o.author_name),
    author_email: asStr(o.author_email),
    workspace_dir: asStr(o.workspace_dir),
    network_timeout_sec: asNum(o.network_timeout_sec, 60),
    enabled: o.enabled === undefined ? true : Boolean(o.enabled),
    last_probe_ok: typeof o.last_probe_ok === "boolean" ? o.last_probe_ok : null,
    last_probe_at: asNum(o.last_probe_at),
    last_error: asStr(o.last_error),
    ...(version ? { version } : {}),
  };
}

function normalizeInferModelOption(raw: unknown): InferModelOption | null {
  if (!isObj(raw)) return null;
  const id = (asStr(raw.id) || asStr(raw.name)).trim();
  if (!id) return null;
  const mode = asStr(raw.mode).trim() === "cloud_api" ? "cloud_api" : "local";
  const modelsDir = asStr(raw.models_dir).trim();
  const models = asStrList(raw.models);
  return {
    id,
    name: asStr(raw.name).trim() || id,
    mode,
    model: asStr(raw.model).trim(),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    chat_enabled: raw.chat_enabled === undefined ? true : Boolean(raw.chat_enabled),
    ...(modelsDir ? { models_dir: modelsDir } : {}),
    ...(models.length > 0 ? { models } : {}),
  };
}

function normalizeInferModelsList(raw: unknown): InferModelOption[] {
  if (!Array.isArray(raw)) return [];
  const out: InferModelOption[] = [];
  for (const item of raw) {
    const m = normalizeInferModelOption(item);
    if (m) out.push(m);
  }
  return out;
}

function normalizeAssistantConfig(raw: unknown): AssistantConfig {
  const o = isObj(raw) ? raw : {};
  const sourceKind = asStr(o.source_kind) === "account" ? "account" : "infer";
  const accountId = asStr(o.account_id).trim();
  const modelId = asStr(o.model_id).trim();
  const availableInferModels = normalizeInferModelsList(o.available_infer_models);
  const version = asStr(o.version);
  return {
    source_kind: sourceKind,
    account_id: accountId || null,
    model_id: modelId || null,
    default_model: asStr(o.default_model),
    workspace_root: asStr(o.workspace_root),
    idle_timeout_sec: asNum(o.idle_timeout_sec, 600),
    plan_confirm_mode: asStr(o.plan_confirm_mode) === "read_only" ? "read_only" : "draft_confirm",
    ...(availableInferModels.length > 0 ? { available_infer_models: availableInferModels } : {}),
    ...(version ? { version } : {}),
    ...(o.updated_at !== undefined ? { updated_at: asNum(o.updated_at) } : {}),
  };
}

export async function fetchOverview(): Promise<AgtOverviewData> {
  if (isDemoMode()) return demoStore.getState().overview;
  const data = await requestWithFallback<JsonObj>("GET", "/agt/overview", null);
  let rawKpis: unknown = data.kpis;
  let rawCliSessions: unknown = data.cli_sessions;
  if (!Array.isArray(rawKpis)) {
    try {
      const k = await request("GET", "/agt/kpi");
      const body = k.body as { items?: unknown[] } | unknown[];
      rawKpis = Array.isArray(body) ? body : (body.items ?? []);
    } catch {
      rawKpis = [];
    }
  }
  if (!Array.isArray(rawCliSessions)) {
    try {
      const c = await request("GET", "/agt/cli-sessions");
      const body = c.body as { items?: unknown[] } | unknown[];
      rawCliSessions = Array.isArray(body) ? body : (body.items ?? []);
    } catch {
      rawCliSessions = [];
    }
  }
  const cliSessions = normalizeCliSessions(rawCliSessions);
  return {
    works: normalizeWorks(data.works, cliSessions),
    questions: normalizeQuestions(data.questions),
    runs: normalizeRuns(data.runs),
    kpis: normalizeKpis(rawKpis),
    cli_sessions: cliSessions,
    closed_window_hours: asNum(data.closed_window_hours, 24),
  };
}

export async function fetchCliSession(id: string): Promise<AgtCliSession> {
  if (isDemoMode()) {
    const found = demoStore.getState().overview.cli_sessions.find((s) => s.id === id);
    if (!found) throw new Error(`CLI session not found: ${id}`);
    return found;
  }
  const raw = await requestWithFallback<JsonObj>("GET", `/agt/cli-sessions/${encodeURIComponent(id)}`, null);
  const session = normalizeCliSession(raw);
  if (!session) throw new Error(`Invalid CLI session response: ${id}`);
  return session;
}

export function encodeUtf8Base64(text: string): string {
  if (!text) return "";
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i] ?? 0);
  }
  return globalThis.btoa(bin);
}

export function decodeUtf8Base64(b64: string): string {
  if (!b64) return "";
  try {
    const bin = globalThis.atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return "";
  }
}

function toCrlf(text: string): string {
  return text.replace(/\r?\n/g, "\r\n");
}

export function formatFeedAsAnsi(session: AgtCliSession): string {
  const lines: string[] = [];
  const head = `\x1b[1;36m${session.name}\x1b[0m \x1b[2m(${session.source_label || session.engine} · ${session.role})\x1b[0m`;
  lines.push(head);
  for (const item of session.feed) {
    switch (item.t) {
      case "sys":
        lines.push(`\x1b[2m[sys] ${toCrlf(item.text)}\x1b[0m`);
        break;
      case "user":
        lines.push(`\r\n\x1b[1;36m> ${toCrlf(item.text)}\x1b[0m`);
        break;
      case "think":
        lines.push(`\x1b[2;3m${toCrlf(item.text)}\x1b[0m`);
        break;
      case "tool": {
        const badge = item.run
          ? "\x1b[36m…\x1b[0m"
          : item.stop
            ? "\x1b[33m■\x1b[0m"
            : item.ok
              ? `\x1b[32m✓ ${item.sec ?? 0}s\x1b[0m`
              : `\x1b[31m✗ ${item.sec ?? 0}s\x1b[0m`;
        lines.push(`\x1b[33m$ ${item.name}${item.arg ? ` ${item.arg}` : ""}\x1b[0m ${badge}`);
        if (item.out) {
          lines.push(`\x1b[2m${toCrlf(item.out)}\x1b[0m`);
        }
        break;
      }
      case "diff":
        lines.push(`\x1b[35m[diff] ${item.files.length} file(s)\x1b[0m`);
        for (const [file, plus, minus] of item.files) {
          lines.push(`  ${file} \x1b[32m+${plus}\x1b[0m \x1b[31m-${minus}\x1b[0m`);
        }
        break;
      case "steps":
        for (const [label, done] of item.items) {
          lines.push(done ? `\x1b[32m✓\x1b[0m ${label}` : `\x1b[2m○ ${label}\x1b[0m`);
        }
        break;
      case "ask":
        lines.push(
          `\x1b[1;33m? ${item.tool}:\x1b[0m ${item.cmd}${item.answer ? ` \x1b[2m(${item.answer})\x1b[0m` : ""}`,
        );
        if (item.why) lines.push(`  \x1b[2m${toCrlf(item.why)}\x1b[0m`);
        break;
      case "agent":
        lines.push(`\r\n${toCrlf(item.text)}`);
        break;
    }
  }
  return lines.join("\r\n") + "\r\n";
}

interface DemoPtyEntry {
  text: string;
  live: boolean;
  cols: number;
  rows: number;
}

const demoPtyBuffers = new Map<string, DemoPtyEntry>();

function ensureDemoPty(id: string): DemoPtyEntry {
  const existing = demoPtyBuffers.get(id);
  if (existing) return existing;
  const session = demoStore.getState().overview.cli_sessions.find((s) => s.id === id);
  const text = session ? formatFeedAsAnsi(session) : "";
  const live = session ? session.state === "running" || (session.state === "idle" && !session.auto) : false;
  const entry: DemoPtyEntry = { text, live, cols: 100, rows: 28 };
  demoPtyBuffers.set(id, entry);
  return entry;
}

export async function fetchCliPty(id: string, offset: number): Promise<CliPtyChunk> {
  const safeOffset = Math.max(0, Math.floor(offset));
  if (isDemoMode()) {
    const session = demoStore.getState().overview.cli_sessions.find((s) => s.id === id);
    const entry = ensureDemoPty(id);
    const fullBytes = new TextEncoder().encode(entry.text);
    const slice = safeOffset < fullBytes.length ? fullBytes.subarray(safeOffset) : new Uint8Array(0);
    let bin = "";
    for (let i = 0; i < slice.length; i++) {
      bin += String.fromCharCode(slice[i] ?? 0);
    }
    return {
      id,
      state: session?.state ?? "closed",
      live: entry.live,
      offset: safeOffset,
      next_offset: fullBytes.length,
      data_b64: bin ? globalThis.btoa(bin) : "",
      cols: entry.cols,
      rows: entry.rows,
      can_resume: session?.can_resume ?? true,
    };
  }
  const raw = await requestWithFallback<JsonObj>(
    "GET",
    `/agt/cli-sessions/${encodeURIComponent(id)}/pty?offset=${safeOffset}`,
    null,
  );
  const cols = asNum(raw["cols"]);
  const rows = asNum(raw["rows"]);
  return {
    id: asStr(raw["id"]) || id,
    state: asStr(raw["state"]) || "idle",
    live: Boolean(raw["live"]),
    offset: asNum(raw["offset"], safeOffset),
    next_offset: asNum(raw["next_offset"], safeOffset),
    data_b64: asStr(raw["data_b64"]),
    ...(cols > 0 ? { cols } : {}),
    ...(rows > 0 ? { rows } : {}),
    ...(raw["can_resume"] !== undefined ? { can_resume: Boolean(raw["can_resume"]) } : {}),
  };
}

export async function sendCliPtyInput(
  id: string,
  opts: { data?: string; cols?: number; rows?: number; signal?: string },
): Promise<void> {
  if (isDemoMode()) {
    const entry = ensureDemoPty(id);
    if (opts.cols !== undefined && opts.cols > 0) entry.cols = opts.cols;
    if (opts.rows !== undefined && opts.rows > 0) entry.rows = opts.rows;
    if (opts.signal) {
      entry.text += `\r\n\x1b[31m[signal ${opts.signal}]\x1b[0m\r\n`;
    }
    if (opts.data) {
      if (opts.data === "\x03") {
        entry.text += "^C\r\n$ ";
      } else if (opts.data === "\r") {
        entry.text += "\r\n$ ";
      } else if (opts.data === "\x7f") {
        entry.text += "\b \b";
      } else {
        entry.text += opts.data;
      }
    }
    return;
  }
  const body: Record<string, unknown> = {
    ...(opts.data !== undefined && opts.data !== "" ? { data_b64: encodeUtf8Base64(opts.data) } : {}),
    ...(opts.cols !== undefined ? { cols: opts.cols } : {}),
    ...(opts.rows !== undefined ? { rows: opts.rows } : {}),
    ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
  };
  await requestWithFallback("POST", `/agt/cli-sessions/${encodeURIComponent(id)}/pty/input`, null, body);
}

export async function answerQuestion(uid: string, choice: "agree" | "other", text?: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => {
      const q = s.overview.questions.find((item) => item.uid === uid);
      if (!q) return s;
      const summary = `${q.title} -> ${choice === "agree" ? "OK" : (text ?? "")}`;
      return {
        ...s,
        answeredLog: [summary, ...s.answeredLog],
        overview: {
          ...s.overview,
          questions: s.overview.questions.filter((item) => item.uid !== uid),
          works: s.overview.works.map((w) => {
            if (w.uid !== q.work_uid) return w;
            return {
              ...w,
              state: "running",
              steps: w.steps.map((st) => (st.state === "waiting" ? { ...st, state: "done" } : st)),
            };
          }),
        },
      };
    });
    return;
  }
  await request("POST", `/agt/questions/${encodeURIComponent(uid)}/answer`, { choice, text });
}

export async function runWorkAction(
  workId: string,
  action: "pause" | "resume" | "stop" | "message",
  text?: string,
): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({
      ...s,
      overview: {
        ...s.overview,
        works: s.overview.works.map((w) => {
          if (w.id !== workId && w.uid !== workId) return w;
          if (action === "pause") return { ...w, state: "paused" };
          if (action === "resume") return { ...w, state: "running" };
          if (action === "stop") return { ...w, state: "cancelled" };
          return text ? { ...w, now: text } : w;
        }),
      },
    }));
    return;
  }
  await request("POST", `/agt/works/${encodeURIComponent(workId)}/action`, { action, text });
}

export async function deleteClosedWork(
  workId: string,
): Promise<{ ok: boolean; deleted_works: number; deleted_dirs: number }> {
  if (isDemoMode()) {
    let deletedWorks = 0;
    mutateDemo((s) => {
      const target = s.overview.works.find((w) => w.id === workId || w.uid === workId);
      if (!target) return s;
      deletedWorks = 1 + target.steps.length;
      const stepIds = new Set(target.steps.map((st) => st.id));
      const stepUids = new Set(target.steps.map((st) => st.uid));
      return {
        ...s,
        overview: {
          ...s.overview,
          works: s.overview.works.filter((w) => w.uid !== target.uid),
          runs: s.overview.runs.filter((r) => r.work_id !== target.id && !stepIds.has(r.work_id)),
          kpis: s.overview.kpis.filter((k) => k.work_id !== target.id),
          cli_sessions: s.overview.cli_sessions.filter(
            (c) =>
              c.id !== target.id &&
              c.work_uid !== target.uid &&
              !stepIds.has(c.id) &&
              !(c.work_uid && stepUids.has(c.work_uid)),
          ),
        },
      };
    });
    return { ok: true, deleted_works: deletedWorks, deleted_dirs: 0 };
  }
  const res = await request("DELETE", `/agt/works/${encodeURIComponent(workId)}`);
  const body = isObj(res.body) ? res.body : {};
  return {
    ok: body.ok !== undefined ? Boolean(body.ok) : true,
    deleted_works: asNum(body.deleted_works),
    deleted_dirs: asNum(body.deleted_dirs),
  };
}

export async function takeoverWork(workId: string): Promise<{ session_id: string }> {
  if (isDemoMode()) {
    const existing = demoStore
      .getState()
      .overview.cli_sessions.find((x) => x.work_uid === workId || x.work_uid === `work-${workId}`);
    const sid = existing?.id ?? `cli-${workId}-${uuid().slice(0, 6)}`;
    mutateDemo((s) => {
      const target = s.overview.works.find((w) => w.id === workId || w.uid === workId);
      const works = s.overview.works.map((w) =>
        w.id === workId || w.uid === workId ? { ...w, human_intervened: true, state: "paused" as const } : w,
      );
      const hasSession = s.overview.cli_sessions.some((c) => c.id === sid);
      const cliSessions = hasSession
        ? s.overview.cli_sessions.map((c) =>
            c.id === sid
              ? {
                  ...c,
                  auto: false,
                  human: true,
                  state: "idle" as const,
                  feed: [...c.feed, { id: uuid(), t: "sys" as const, text: "Operator takeover active (interactive)." }],
                }
              : c,
          )
        : [
            ...s.overview.cli_sessions,
            {
              id: sid,
              name: target ? `CLI · ${target.id}` : `CLI · ${workId}`,
              role: "operator-takeover",
              engine: s.assistantConfig.source_kind === "infer" ? "infer" : "claude",
              source_label: assistantSourceSummary(s),
              state: "idle" as const,
              auto: false,
              human: true,
              ...(target ? { work_uid: target.uid } : {}),
              usage: [0, 0, 0] as [number, number, number],
              stream_cursor: 1,
              feed: [{ id: uuid(), t: "sys" as const, text: "Operator takeover session opened." }],
            },
          ];
      return { ...s, overview: { ...s.overview, works, cli_sessions: cliSessions } };
    });
    return { session_id: sid };
  }
  return requestWithFallback<{ session_id: string }>(
    "POST",
    `/agt/works/${encodeURIComponent(workId)}/takeover`,
    null,
    {},
  );
}

export async function resumeCliSession(
  id: string,
  text = "",
  opts?: { pty?: boolean; cols?: number; rows?: number },
): Promise<{ sessionId: string; workId: string; state: string }> {
  if (isDemoMode()) {
    const isInteractivePty = Boolean(opts?.pty);
    mutateDemo((s) => {
      const source = assistantSourceSummary(s);
      const exists = s.overview.cli_sessions.some((c) => c.id === id);
      const cleanText = text.trim();
      const addIn = cleanText ? Math.max(120, cleanText.length * 4) : 0;
      const addOut = cleanText ? 260 : 0;
      const reply = `[${source}] Resumed "${id}". Received: "${cleanText}". Checked workspace state; ready for next step.`;
      const appended: CliFeedItem[] = cleanText
        ? [
            { id: uuid(), t: "sys", text: "Session resumed (Resume)." },
            { id: uuid(), t: "user", text: cleanText },
            { id: uuid(), t: "agent", text: reply },
          ]
        : [{ id: uuid(), t: "sys", text: "Interactive PTY session resumed." }];
      const nextState: CliSessionState = isInteractivePty ? "running" : "idle";
      const nextSessions: AgtCliSession[] = exists
        ? s.overview.cli_sessions.map((c) =>
            c.id === id
              ? {
                  ...c,
                  auto: false,
                  human: true,
                  state: nextState,
                  usage: [c.usage[0] + addIn, c.usage[1] + addOut, c.usage[2] + (cleanText ? 64 : 0)],
                  feed: [...c.feed, ...appended],
                }
              : c,
          )
        : [
            ...s.overview.cli_sessions,
            {
              id,
              name: `CLI · ${id}`,
              role: "resumed",
              engine: s.assistantConfig.source_kind === "infer" ? "infer" : "claude",
              source_label: source,
              state: nextState,
              auto: false,
              human: true,
              can_resume: true,
              usage: [addIn, addOut, cleanText ? 64 : 0],
              stream_cursor: appended.length,
              feed: appended,
            },
          ];
      return {
        ...s,
        overview: {
          ...s.overview,
          cli_sessions: nextSessions,
        },
      };
    });
    const entry = ensureDemoPty(id);
    if (opts?.cols) entry.cols = opts.cols;
    if (opts?.rows) entry.rows = opts.rows;
    if (isInteractivePty) {
      entry.live = true;
      entry.text += "\r\n\x1b[1;32m● Interactive PTY resumed\x1b[0m\r\n$ ";
    } else if (text.trim()) {
      entry.text += `\r\n\x1b[1;36m> ${toCrlf(text.trim())}\x1b[0m\r\n`;
    }
    return { sessionId: id, workId: id, state: isInteractivePty ? "running" : "idle" };
  }
  const body: Record<string, unknown> = {
    ...(text ? { text } : {}),
    ...(opts?.pty ? { pty: true } : {}),
    ...(opts?.cols !== undefined ? { cols: opts.cols } : {}),
    ...(opts?.rows !== undefined ? { rows: opts.rows } : {}),
  };
  const res = await requestWithFallback<JsonObj>(
    "POST",
    `/agt/cli-sessions/${encodeURIComponent(id)}/resume`,
    null,
    body,
  );
  const sessionId =
    asStr(res["sessionId"]) || asStr(res["session_id"]) || asStr(res["workId"]) || asStr(res["work_id"]) || id;
  const workId = asStr(res["workId"]) || asStr(res["work_id"]) || sessionId;
  const state = asStr(res["state"]) || "running";
  return { sessionId, workId, state };
}

export async function sendCliTurn(sessionId: string, text: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => {
      const source = assistantSourceSummary(s);
      return {
        ...s,
        overview: {
          ...s.overview,
          cli_sessions: s.overview.cli_sessions.map((c) => {
            if (c.id !== sessionId) return c;
            const addIn = Math.max(120, text.length * 4);
            const addOut = 260;
            const reply = `[${source}] Received: "${text}". Checked workspace state; ready for next step.`;
            return {
              ...c,
              ...(c.id === "cli-assistant" ? { source_label: source } : {}),
              state: "idle",
              usage: [c.usage[0] + addIn, c.usage[1] + addOut, c.usage[2] + 64],
              feed: [...c.feed, { id: uuid(), t: "user", text }, { id: uuid(), t: "agent", text: reply }],
            };
          }),
        },
      };
    });
    return;
  }
  await requestWithFallback(
    "POST",
    `/agt/cli-sessions/${encodeURIComponent(sessionId)}/turns`,
    `/cli-sessions/${encodeURIComponent(sessionId)}/turns`,
    { text },
  );
}

export async function interruptCliSession(sessionId: string): Promise<void> {
  if (isDemoMode()) {
    const entry = ensureDemoPty(sessionId);
    entry.live = false;
    entry.text += "\r\n\x1b[33m● Session stopped by operator.\x1b[0m\r\n";
    mutateDemo((s) => ({
      ...s,
      overview: {
        ...s.overview,
        cli_sessions: s.overview.cli_sessions.map((c) =>
          c.id === sessionId
            ? {
                ...c,
                state: "closed",
                can_resume: true,
                feed: [
                  ...c.feed.map((it) => (it.t === "tool" && it.run ? { ...it, run: false, stop: true } : it)),
                  { id: uuid(), t: "sys", text: "Session stopped by operator." },
                ],
              }
            : c,
        ),
      },
    }));
    return;
  }
  await requestWithFallback(
    "POST",
    `/agt/works/${encodeURIComponent(sessionId)}/action`,
    `/agt/cli-sessions/${encodeURIComponent(sessionId)}/interrupt`,
    { action: "stop" },
  );
}

export async function takeoverCliSession(sessionId: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({
      ...s,
      overview: {
        ...s.overview,
        cli_sessions: s.overview.cli_sessions.map((c) =>
          c.id === sessionId
            ? {
                ...c,
                auto: false,
                human: true,
                state: "idle",
                feed: [
                  ...c.feed.map((it) => (it.t === "tool" && it.run ? { ...it, run: false, stop: true } : it)),
                  { id: uuid(), t: "sys", text: "Session taken over by operator." },
                ],
              }
            : c,
        ),
      },
    }));
    return;
  }
  await requestWithFallback(
    "POST",
    `/agt/cli-sessions/${encodeURIComponent(sessionId)}/takeover`,
    `/cli-sessions/${encodeURIComponent(sessionId)}/takeover`,
    {},
  );
}

export async function replyCliApproval(sessionId: string, qid: string, allow: boolean): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({
      ...s,
      overview: {
        ...s.overview,
        cli_sessions: s.overview.cli_sessions.map((c) => {
          if (c.id !== sessionId) return c;
          const nextFeed = c.feed.map((it) =>
            it.t === "ask" && it.qid === qid ? { ...it, answer: allow ? ("allow" as const) : ("deny" as const) } : it,
          );
          const extra = allow
            ? {
                id: uuid(),
                t: "tool" as const,
                name: "git.probe",
                arg: "github-course-ro",
                ok: true,
                sec: 1,
                out: "HEAD refs/heads/main (verified pinned known_hosts)",
              }
            : { id: uuid(), t: "sys" as const, text: "Command denied by operator." };
          const stillPending = nextFeed.some((it) => it.t === "ask" && !it.answer);
          return {
            ...c,
            state: stillPending ? "waiting_answer" : "idle",
            feed: [...nextFeed, extra],
          };
        }),
      },
    }));
    return;
  }
  await requestWithFallback(
    "POST",
    `/agt/cli-sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(qid)}`,
    `/cli-sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(qid)}`,
    { allow },
  );
}

// === Settings: Assistant, AI Accounts, Infer Models, Git Accounts ===

export async function fetchAssistantConfig(): Promise<AssistantConfig> {
  if (isDemoMode()) return demoStore.getState().assistantConfig;
  const raw = await requestWithFallback<unknown>("GET", "/agt/assistant-config", "/agt/settings/assistant");
  return normalizeAssistantConfig(raw);
}

export async function saveAssistantConfig(input: AssistantConfigInput, version?: string): Promise<AssistantConfig> {
  if (isDemoMode()) {
    const next: AssistantConfig = {
      ...input,
      account_id: input.source_kind === "account" ? input.account_id : null,
      model_id: input.source_kind === "infer" ? input.model_id : null,
      version: String(Number(version ?? "1") + 1),
      updated_at: Math.floor(Date.now() / 1000),
    };
    mutateDemo((s) => {
      const updatedSnap = { ...s, assistantConfig: next };
      const label = assistantSourceSummary(updatedSnap);
      return {
        ...updatedSnap,
        overview: {
          ...s.overview,
          cli_sessions: s.overview.cli_sessions.map((c) =>
            c.id === "cli-assistant"
              ? {
                  ...c,
                  engine:
                    next.source_kind === "infer"
                      ? "infer"
                      : (s.aiAccounts.find((a) => a.name === next.account_id)?.engine ?? "claude"),
                  source_label: label,
                }
              : c,
          ),
        },
      };
    });
    return next;
  }
  const headers = version ? ifMatch(version).headers : undefined;
  const raw = await requestWithFallback<unknown>(
    "PATCH",
    "/agt/assistant-config",
    "/agt/settings/assistant",
    input,
    headers,
  );
  return normalizeAssistantConfig(raw);
}

export async function fetchInferModels(): Promise<InferModelOption[]> {
  if (isDemoMode()) return demoStore.getState().inferModels;
  const body = await requestWithFallback<{ items?: InferModelOption[] } | InferModelOption[]>(
    "GET",
    "/assist/models",
    "/agt/infer-models",
  );
  return Array.isArray(body) ? body : (body.items ?? []);
}

function extractServerOptions(raw: unknown): ClusterServerOption[] {
  const list = Array.isArray(raw)
    ? raw
    : isObj(raw)
      ? Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.servers)
          ? raw.servers
          : []
      : [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const item of list) {
    let name = "";
    if (typeof item === "string") {
      name = item.trim();
    } else if (isObj(item)) {
      name = (asStr(item.name) || asStr(item.id) || asStr(item.hostname)).trim();
    }
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  names.sort((a, b) => a.localeCompare(b));
  return names.map((name) => ({ id: name, name }));
}

export async function fetchClusterServers(demo: boolean): Promise<ClusterServerOption[]> {
  if (demo) {
    return [
      { id: "srv-a", name: "srv-a" },
      { id: "srv-ct103", name: "srv-ct103" },
    ];
  }
  try {
    const body = await requestWithFallback<unknown>("GET", "/units?implements=vms.server/1", "/servers");
    return extractServerOptions(body);
  } catch {
    return [];
  }
}

export interface AiModelOption {
  value: string;
  label: string;
  accountName: string;
  model: string;
}

/** Список моделей ИИ строго из allowed_models включённых учёток (account:<id>:<model>). */
export function buildAiModelOptions(accounts: readonly AiAccount[]): AiModelOption[] {
  const seen = new Set<string>();
  const out: AiModelOption[] = [];
  for (const acc of accounts) {
    if (!acc.enabled || !acc.name) continue;
    for (const rawModel of acc.allowed_models) {
      const model = rawModel.trim();
      if (!model) continue;
      const value = `account:${acc.name}:${model}`;
      if (seen.has(value)) continue;
      seen.add(value);
      out.push({
        value,
        label: `${acc.name} · ${model}`,
        accountName: acc.name,
        model,
      });
    }
  }
  return out;
}

/** Короткая подпись для значения вида account:<id>:<model>. */
export function formatAiModelLabel(value: string, accounts?: readonly AiAccount[]): string {
  if (!value) return "";
  if (value.startsWith("account:")) {
    const rest = value.slice("account:".length);
    const sep = rest.indexOf(":");
    if (sep > 0) {
      const accId = rest.slice(0, sep);
      const model = rest.slice(sep + 1);
      const acc = accounts?.find((a) => a.name === accId);
      return `${acc?.name ?? accId} · ${model}`;
    }
  }
  return value;
}

export async function fetchAiAccounts(): Promise<AiAccount[]> {
  if (isDemoMode()) return demoStore.getState().aiAccounts;
  const body = await requestWithFallback<{ items?: unknown[]; accounts?: unknown[] } | unknown[]>(
    "GET",
    "/assist/accounts",
    null,
  );
  const rawList = Array.isArray(body) ? body : (body.items ?? body.accounts ?? []);
  return rawList.map(normalizeAiAccount);
}

export function useAiAccounts(enabled = true): {
  accounts: AiAccount[];
  modelOptions: AiModelOption[];
  isPending: boolean;
} {
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();
  const q = useQuery({
    queryKey: ["agt", "ai-accounts"],
    queryFn: fetchAiAccounts,
    enabled: enabled && !demo,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const accounts = enabled ? (demo ? demoSnap.aiAccounts : (q.data ?? [])) : [];
  return {
    accounts,
    modelOptions: buildAiModelOptions(accounts),
    isPending: enabled && !demo && q.isPending,
  };
}

export async function createAiAccount(input: AiAccountInput): Promise<AiAccount> {
  if (isDemoMode()) {
    const created: AiAccount = {
      name: input.name,
      vendor: input.vendor,
      kind: input.kind,
      engine: input.engine,
      holder: input.holder,
      plan: input.plan,
      auth_method: input.auth_method,
      ...(input.infer_model_id?.trim() ? { infer_model_id: input.infer_model_id.trim() } : {}),
      auth_username: input.auth_username?.trim() ?? "",
      has_secret: Boolean(input.auth_secret?.trim()),
      has_password: Boolean(input.auth_password_secret?.trim()),
      enabled: input.enabled,
      drain: input.drain,
      max_concurrent: input.kind === "oauth_cli" ? 1 : Math.max(1, input.max_concurrent),
      priority: input.priority,
      cooldown_sec: input.cooldown_sec,
      default_model: input.default_model,
      allowed_models: input.allowed_models,
      base_url: input.base_url,
      proxy_url: input.proxy_url,
      server: input.server,
      profile_dir: input.profile_dir,
      has_profile_bundle: false,
      worker_labels: input.worker_labels,
      daily_token_limit: input.daily_token_limit,
      monthly_token_limit: input.monthly_token_limit,
      monthly_budget_usd: input.monthly_budget_usd,
      state: computeAccountState({ enabled: input.enabled, drain: input.drain, in_flight: 0, last_error: "" }),
      in_flight: 0,
      quota_remaining: -1,
      quota_source: "",
      usage: { tokens: 0, turns: 0, observed_at: 0 },
      ...(input.cli_command?.trim() ? { cli_command: input.cli_command.trim() } : {}),
      ...(input.cli_args && input.cli_args.length > 0 ? { cli_args: [...input.cli_args] } : {}),
      ...(input.cli_resume_args && input.cli_resume_args.length > 0
        ? { cli_resume_args: [...input.cli_resume_args] }
        : {}),
      ...(input.cli_login_args && input.cli_login_args.length > 0 ? { cli_login_args: [...input.cli_login_args] } : {}),
      ...(input.cli_profile_env?.trim() ? { cli_profile_env: input.cli_profile_env.trim() } : {}),
      ...(input.cli_env && Object.keys(input.cli_env).length > 0 ? { cli_env: { ...input.cli_env } } : {}),
      last_error: "",
      version: "1",
    };
    mutateDemo((s) => ({
      ...s,
      aiAccounts: [...s.aiAccounts.filter((a) => a.name !== created.name), created],
    }));
    return created;
  }
  const res = await request("POST", "/assist/accounts", input);
  return normalizeAiAccount(res.body);
}

export async function updateAiAccount(
  name: string,
  input: Partial<AiAccountInput>,
  version?: string,
): Promise<AiAccount> {
  if (isDemoMode()) {
    const existing = demoStore.getState().aiAccounts.find((acc) => acc.name === name);
    if (!existing) throw new Error(`Account not found: ${name}`);
    const kind = input.kind ?? existing.kind;
    const definedPatch = Object.fromEntries(
      Object.entries(input as Record<string, unknown>).filter(([, v]) => v !== undefined),
    );
    const next = normalizeAiAccount({
      ...existing,
      ...definedPatch,
      name: existing.name,
      kind,
      auth_method: input.auth_method ?? existing.auth_method,
      auth_username: input.auth_username !== undefined ? input.auth_username.trim() : existing.auth_username,
      has_secret: input.auth_secret?.trim() ? true : existing.has_secret,
      has_password: input.auth_password_secret?.trim() ? true : existing.has_password,
      max_concurrent: kind === "oauth_cli" ? 1 : Math.max(1, input.max_concurrent ?? existing.max_concurrent),
      version: String(Number(existing.version ?? "1") + 1),
    });
    next.state = computeAccountState(next);
    mutateDemo((s) => ({
      ...s,
      aiAccounts: s.aiAccounts.map((acc) => (acc.name === name ? next : acc)),
    }));
    return next;
  }
  const headers = version ? ifMatch(version).headers : undefined;
  const res = await request("PATCH", `/assist/accounts/${encodeURIComponent(name)}`, input, headers);
  return normalizeAiAccount(res.body);
}

export async function deleteAiAccount(name: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({ ...s, aiAccounts: s.aiAccounts.filter((a) => a.name !== name) }));
    return;
  }
  await request("DELETE", `/assist/accounts/${encodeURIComponent(name)}`);
}

export async function probeAiAccount(name: string): Promise<AiAccountProbeResult> {
  if (isDemoMode()) {
    const acc = demoStore.getState().aiAccounts.find((a) => a.name === name);
    const now = Math.floor(Date.now() / 1000);
    if (!acc) return { ok: false, latency_ms: 12, message: "not_found", checked_at: now };
    const hasCreds =
      acc.auth_method === "infer" || acc.kind === "infer"
        ? Boolean(acc.infer_model_id?.trim())
        : acc.auth_method === "profile"
          ? Boolean(acc.has_profile_bundle || acc.profile_dir || acc.has_secret)
          : acc.has_secret;
    const ok = acc.enabled && hasCreds;
    const message = ok
      ? `${acc.vendor}/${acc.kind} OK (${acc.default_model || acc.engine})`
      : !acc.enabled
        ? "account_disabled"
        : "missing_credentials";
    const latency = 140 + (shortHash(name).charCodeAt(0) % 90);
    mutateDemo((s) => ({
      ...s,
      aiAccounts: s.aiAccounts.map((a) =>
        a.name === name
          ? {
              ...a,
              last_error: ok ? "" : message,
              state: computeAccountState({ ...a, last_error: ok ? "" : message }),
            }
          : a,
      ),
    }));
    return { ok, latency_ms: latency, message, checked_at: now, state: ok ? "ready" : acc.state };
  }
  const res = await request("POST", `/assist/accounts/${encodeURIComponent(name)}/probe`, {});
  return res.body as AiAccountProbeResult;
}

function extractModelIds(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : isObj(raw)
      ? Array.isArray(raw.models)
        ? raw.models
        : Array.isArray(raw.items)
          ? raw.items
          : []
      : [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      if (item.trim()) out.push(item.trim());
    } else if (isObj(item)) {
      const id = asStr(item.id) || asStr(item.slug) || asStr(item.name);
      if (id.trim()) out.push(id.trim());
    }
  }
  return mergeUniqueModels(out);
}

export async function fetchAiAccountModels(
  name: string,
  vendor: AiVendor,
  engine: AiEngine,
): Promise<AiAccountModelsResult> {
  const fallback = catalogModelsFor(vendor, engine);
  if (isDemoMode()) {
    const acc = demoStore.getState().aiAccounts.find((a) => a.name === name);
    const sameCombo = acc !== undefined && acc.vendor === vendor && acc.engine === engine;
    return {
      models: sameCombo ? mergeUniqueModels(acc.available_models, acc.allowed_models, fallback) : fallback,
      source: sameCombo ? "demo" : "catalog",
      fetched_at: Math.floor(Date.now() / 1000),
    };
  }
  if (!name.trim()) {
    return { models: fallback, source: "catalog" };
  }
  try {
    const res = await request("GET", `/assist/accounts/${encodeURIComponent(name)}/models`);
    const live = extractModelIds(res.body);
    if (live.length > 0) {
      const source = isObj(res.body) ? asStr(res.body.source, "live") : "live";
      const fetchedAt = isObj(res.body) ? asNum(res.body.fetched_at) : 0;
      return {
        models: live,
        source,
        ...(fetchedAt > 0 ? { fetched_at: fetchedAt } : {}),
      };
    }
  } catch {
    // Fallback to built-in catalog when endpoint is unavailable or account is new
  }
  return { models: fallback, source: "catalog" };
}

interface DemoCliLoginSession {
  accountId: string;
  loginId: string;
  state: AiCliLoginState;
  output: string;
  urls: string[];
  deviceCode: string;
  profileDir: string;
  error: string;
  polls: number;
}

const demoCliLogins = new Map<string, DemoCliLoginSession>();

function demoCliLoginKey(accountId: string, loginId: string): string {
  return `${accountId}:${loginId}`;
}

export async function startAiCliLogin(accountId: string): Promise<AiCliLoginStartResult> {
  if (isDemoMode()) {
    const acc = demoStore.getState().aiAccounts.find((a) => a.name === accountId);
    const loginId = `demo-cli-${uuid().slice(0, 8)}`;
    const engine = acc?.engine ?? "claude";
    const cmd = acc?.cli_command?.trim() || (engine === "custom" ? "cli" : engine);
    const loginArgs =
      acc?.cli_login_args && acc.cli_login_args.length > 0
        ? acc.cli_login_args
        : engine === "codex"
          ? ["login", "--device-auth"]
          : engine === "claude"
            ? ["auth", "login"]
            : ["login"];
    const profileDir = "";
    const cmdLine = `$ ${[cmd, ...loginArgs].join(" ")}`;
    let urls: string[];
    let deviceCode = "";
    let output: string;
    if (engine === "codex") {
      const code = `${shortHash(loginId).slice(0, 4).toUpperCase()}-${shortHash(accountId).slice(0, 4).toUpperCase()}`;
      deviceCode = code;
      urls = ["https://auth.openai.com/codex/device"];
      output = [
        cmdLine,
        "Profile store: 01-store (temporary isolated profile)",
        "Follow these steps to sign in with ChatGPT using device code:",
        `1. Open: ${urls[0]}`,
        `2. Enter one-time code: ${code}`,
        "Waiting for authorization…",
      ].join("\n");
    } else if (engine === "agy" || engine === "gemini") {
      urls = [`https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(cmd)}&state=${loginId}`];
      output = [
        cmdLine,
        "Profile store: 01-store (temporary isolated profile)",
        `Open the following URL in your browser to sign in:`,
        urls[0],
        "Waiting for browser callback or pasted auth code…",
      ].join("\n");
    } else {
      urls = [`https://claude.ai/oauth/authorize?client_id=claude-cli&state=${loginId}`];
      output = [
        cmdLine,
        "Profile store: 01-store (temporary isolated profile)",
        "Browser didn't open? Use the URL below to sign in:",
        urls[0],
        "Paste code here if prompted >",
      ].join("\n");
    }
    demoCliLogins.set(demoCliLoginKey(accountId, loginId), {
      accountId,
      loginId,
      state: "running",
      output,
      urls,
      deviceCode,
      profileDir,
      error: "",
      polls: 0,
    });
    return { login_id: loginId, state: "running" };
  }
  const res = await request("POST", `/assist/accounts/${encodeURIComponent(accountId)}/cli-login/start`, {});
  const o = isObj(res.body) ? res.body : {};
  return {
    login_id: asStr(o.login_id),
    state: asStr(o.state) || "running",
  };
}

export async function pollAiCliLogin(accountId: string, loginId: string): Promise<AiCliLoginStatus> {
  if (isDemoMode()) {
    const session = demoCliLogins.get(demoCliLoginKey(accountId, loginId));
    if (!session) {
      return {
        login_id: loginId,
        state: "failed",
        output: "",
        urls: [],
        device_code: "",
        profile_dir: "",
        error: "CLI login session not found",
      };
    }
    if (session.state === "running") {
      session.polls += 1;
      if (session.polls >= 4) {
        session.state = "done";
        session.output = `${session.output}\n✓ Authenticated. Profile saved to 01-store.`;
        const now = Math.floor(Date.now() / 1000);
        mutateDemo((s) => ({
          ...s,
          aiAccounts: s.aiAccounts.map((a) =>
            a.name === accountId
              ? {
                  ...a,
                  profile_dir: "",
                  has_profile_bundle: true,
                  profile_files_count: 3,
                  profile_size_bytes: 12480,
                  profile_updated_at: now,
                  profile_updated_by: a.server || "srv-a",
                }
              : a,
          ),
        }));
      }
    }
    return {
      login_id: session.loginId,
      state: session.state,
      output: session.output,
      pty_b64: encodeUtf8Base64(toCrlf(session.output)),
      urls: [...session.urls],
      device_code: session.deviceCode,
      profile_dir: session.profileDir,
      error: session.error,
    };
  }
  const res = await request(
    "GET",
    `/assist/accounts/${encodeURIComponent(accountId)}/cli-login/${encodeURIComponent(loginId)}`,
  );
  const o = isObj(res.body) ? res.body : {};
  const rawState = asStr(o.state).trim().toLowerCase();
  const state: AiCliLoginState = rawState === "done" || rawState === "failed" ? rawState : "running";
  const ptyB64 = asStr(o.pty_b64);
  return {
    login_id: asStr(o.login_id) || loginId,
    state,
    output: asStr(o.output),
    ...(ptyB64 ? { pty_b64: ptyB64 } : {}),
    urls: asStrList(o.urls),
    device_code: asStr(o.device_code),
    profile_dir: asStr(o.profile_dir),
    error: asStr(o.error),
  };
}

export async function sendAiCliLoginInput(
  accountId: string,
  loginId: string,
  text: string,
  cancel?: boolean,
  raw?: boolean,
  cols?: number,
  rows?: number,
): Promise<void> {
  if (isDemoMode()) {
    const session = demoCliLogins.get(demoCliLoginKey(accountId, loginId));
    if (!session || session.state !== "running") return;
    if (cancel || (raw && text === "\x03")) {
      session.state = "failed";
      session.error = "Cancelled by operator";
      session.output = `${session.output}\n^C Cancelled by operator.`;
      return;
    }
    if ((cols !== undefined || rows !== undefined) && !text && !raw) {
      return;
    }
    if (raw) {
      if (text.includes("\r") || text.includes("\n")) {
        session.output = `${session.output}\n✓ Authorization accepted. Profile saved to 01-store.`;
        session.state = "done";
        const now = Math.floor(Date.now() / 1000);
        mutateDemo((s) => ({
          ...s,
          aiAccounts: s.aiAccounts.map((a) =>
            a.name === accountId
              ? {
                  ...a,
                  profile_dir: "",
                  has_profile_bundle: true,
                  profile_files_count: 3,
                  profile_size_bytes: 12480,
                  profile_updated_at: now,
                  profile_updated_by: a.server || "srv-a",
                }
              : a,
          ),
        }));
      } else if (text === "\x7f") {
        session.output = session.output.slice(0, -1);
      } else {
        session.output += text;
      }
      return;
    }
    const clean = text.trim();
    session.output = `${session.output}\n> ${clean || "(Enter)"}\n✓ Authorization accepted. Profile saved to 01-store.`;
    session.state = "done";
    const now = Math.floor(Date.now() / 1000);
    mutateDemo((s) => ({
      ...s,
      aiAccounts: s.aiAccounts.map((a) =>
        a.name === accountId
          ? {
              ...a,
              profile_dir: "",
              has_profile_bundle: true,
              profile_files_count: 3,
              profile_size_bytes: 12480,
              profile_updated_at: now,
              profile_updated_by: a.server || "srv-a",
            }
          : a,
      ),
    }));
    return;
  }
  const body: Record<string, unknown> = {
    text,
    ...(cancel ? { cancel: true } : {}),
    ...(raw ? { raw: true, ...(text ? { data_b64: encodeUtf8Base64(text) } : {}) } : {}),
    ...(cols !== undefined && cols > 0 ? { cols } : {}),
    ...(rows !== undefined && rows > 0 ? { rows } : {}),
  };
  await request(
    "POST",
    `/assist/accounts/${encodeURIComponent(accountId)}/cli-login/${encodeURIComponent(loginId)}/input`,
    body,
  );
}

export interface GitRepoOption {
  id: string;
  label: string;
  account: string;
  repo: string;
}

export function buildGitRepoOptions(accounts: readonly GitAccount[]): GitRepoOption[] {
  const seen = new Set<string>();
  const out: GitRepoOption[] = [];
  for (const acc of accounts) {
    if (!acc.enabled) continue;
    const accLabel = acc.display_name || acc.name;
    for (const rawRepo of acc.scope_repos) {
      const repo = rawRepo.trim();
      if (!repo || repo.includes("*")) continue;
      const id = `${acc.name}:${repo}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, label: `${accLabel} · ${repo}`, account: acc.name, repo });
    }
  }
  return out;
}

export async function fetchGitAccounts(): Promise<GitAccount[]> {
  if (isDemoMode()) return demoStore.getState().gitAccounts;
  const body = await requestWithFallback<{ items?: unknown[]; accounts?: unknown[] } | unknown[]>(
    "GET",
    "/agt/git-accounts",
    null,
  );
  const rawList = Array.isArray(body) ? body : (body.items ?? body.accounts ?? []);
  return rawList.map(normalizeGitAccount);
}

export function useGitAccounts(): { accounts: GitAccount[]; repoOptions: GitRepoOption[]; isPending: boolean } {
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();
  const q = useQuery({
    queryKey: ["agt", "git-accounts"],
    queryFn: fetchGitAccounts,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const accounts = demo ? demoSnap.gitAccounts : (q.data ?? []);
  return {
    accounts,
    repoOptions: buildGitRepoOptions(accounts),
    isPending: !demo && q.isPending,
  };
}

export async function createGitAccount(input: GitAccountInput): Promise<GitAccount> {
  if (isDemoMode()) {
    const hash = shortHash(`${input.name}:${input.host}:${input.auth_secret ?? ""}`);
    const created: GitAccount = {
      name: input.name,
      display_name: input.display_name || input.name,
      host: input.host,
      protocol: input.protocol,
      auth_kind: input.auth_kind,
      username: input.username,
      has_secret: input.auth_kind !== "none" && Boolean(input.auth_secret?.trim()),
      fingerprint:
        input.auth_kind === "none"
          ? ""
          : input.auth_kind === "ssh_key"
            ? `SHA256:${hash}k9mN2pQ`
            : `pat:sha256:${hash}`,
      public_key:
        input.auth_kind === "ssh_key"
          ? `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI${hash}DemoDeployKey ${input.author_email}`
          : "",
      known_hosts: input.known_hosts,
      scope_repos: input.scope_repos,
      access_level: input.access_level,
      author_name: input.author_name,
      author_email: input.author_email,
      workspace_dir: input.workspace_dir ?? "",
      network_timeout_sec: input.network_timeout_sec,
      enabled: input.enabled,
      last_probe_ok: null,
      last_probe_at: 0,
      last_error: "",
      version: "1",
    };
    mutateDemo((s) => ({
      ...s,
      gitAccounts: [...s.gitAccounts.filter((g) => g.name !== created.name), created],
    }));
    return created;
  }
  const res = await request("POST", "/agt/git-accounts", input);
  return normalizeGitAccount(res.body);
}

export async function updateGitAccount(
  name: string,
  input: Partial<GitAccountInput>,
  version?: string,
): Promise<GitAccount> {
  if (isDemoMode()) {
    const existing = demoStore.getState().gitAccounts.find((acc) => acc.name === name);
    if (!existing) throw new Error(`Git account not found: ${name}`);
    const hash = input.auth_secret?.trim() ? shortHash(`${name}:${input.auth_secret}`) : null;
    const authKind = input.auth_kind ?? existing.auth_kind;
    const next: GitAccount = {
      ...existing,
      ...input,
      name: existing.name,
      has_secret: authKind === "none" ? false : hash ? true : existing.has_secret,
      fingerprint:
        authKind === "none"
          ? ""
          : hash
            ? authKind === "ssh_key"
              ? `SHA256:${hash}k9mN2pQ`
              : `pat:sha256:${hash}`
            : existing.fingerprint,
      version: String(Number(existing.version ?? "1") + 1),
    };
    mutateDemo((s) => ({
      ...s,
      gitAccounts: s.gitAccounts.map((acc) => (acc.name === name ? next : acc)),
    }));
    return next;
  }
  const headers = version ? ifMatch(version).headers : undefined;
  const res = await request("PATCH", `/agt/git-accounts/${encodeURIComponent(name)}`, input, headers);
  return normalizeGitAccount(res.body);
}

export async function deleteGitAccount(name: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({ ...s, gitAccounts: s.gitAccounts.filter((g) => g.name !== name) }));
    return;
  }
  await request("DELETE", `/agt/git-accounts/${encodeURIComponent(name)}`);
}

export async function testGitAccount(name: string, repo?: string): Promise<GitAccountTestResult> {
  if (isDemoMode()) {
    const acc = demoStore.getState().gitAccounts.find((g) => g.name === name);
    const now = Math.floor(Date.now() / 1000);
    if (!acc) return { ok: false, latency_ms: 10, message: "not_found", repo: repo ?? "", checked_at: now };
    const targetRepo = repo || acc.scope_repos[0] || "";
    const ok =
      acc.enabled &&
      (acc.auth_kind === "none" || acc.has_secret) &&
      targetRepo !== "" &&
      (acc.protocol !== "ssh" || acc.known_hosts.trim() !== "");
    const message = ok
      ? `HEAD refs/heads/main (${acc.protocol}, ${acc.access_level})`
      : !acc.enabled
        ? "account_disabled"
        : acc.protocol === "ssh" && !acc.known_hosts.trim()
          ? "missing_known_hosts"
          : "missing_secret";
    const latency = 180 + (shortHash(name).charCodeAt(1) % 110);
    mutateDemo((s) => ({
      ...s,
      gitAccounts: s.gitAccounts.map((g) =>
        g.name === name ? { ...g, last_probe_ok: ok, last_probe_at: now, last_error: ok ? "" : message } : g,
      ),
    }));
    return { ok, latency_ms: latency, message, repo: targetRepo, checked_at: now };
  }
  const res = await request("POST", `/agt/git-accounts/${encodeURIComponent(name)}/test`, repo ? { repo } : {});
  return res.body as GitAccountTestResult;
}

// === Skill files (GET/POST/PUT/DELETE /operator/v1/agt/skill-files) ===

export interface SkillFileItem {
  id?: string;
  path: string;
  name: string;
  source?: string;
  bytes?: number;
  updated_at?: number;
}

interface SkillFilesCacheState {
  items: SkillFileItem[];
  loaded: boolean;
  unavailable: boolean;
}

export const skillFilesStore = createStore<SkillFilesCacheState>(() => ({
  items: [],
  loaded: false,
  unavailable: false,
}));

export function useSkillFilesCache(): SkillFilesCacheState {
  return useStore(skillFilesStore, (s) => s);
}

function normalizeSkillFiles(raw: unknown): SkillFileItem[] {
  const list = Array.isArray(raw)
    ? raw
    : isObj(raw)
      ? Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.files)
          ? raw.files
          : []
      : [];
  const seen = new Set<string>();
  const out: SkillFileItem[] = [];
  for (const entry of list) {
    let filePath = "";
    let name = "";
    let bytes: number | undefined;
    let updatedAt: number | undefined;
    let source: string | undefined;
    if (typeof entry === "string") {
      filePath = entry.trim();
      const parts = filePath.split("/");
      name = parts[parts.length - 1] || filePath;
    } else if (isObj(entry)) {
      const rawName = asStr(entry.name).trim();
      filePath = (
        asStr(entry.id) ||
        asStr(entry.path) ||
        asStr(entry.uri) ||
        (rawName ? `skill://${rawName}` : "")
      ).trim();
      const parts = filePath.split("/");
      name = (rawName || parts[parts.length - 1] || filePath).trim();
      if (entry.bytes !== undefined) bytes = asNum(entry.bytes);
      if (entry.updated_at !== undefined) updatedAt = asNum(entry.updated_at);
      if (asStr(entry.source)) source = asStr(entry.source);
    }
    if (filePath && !seen.has(filePath)) {
      seen.add(filePath);
      out.push({
        id: filePath,
        path: filePath,
        name,
        ...(source ? { source } : {}),
        ...(bytes !== undefined ? { bytes } : {}),
        ...(updatedAt !== undefined ? { updated_at: updatedAt } : {}),
      });
    }
  }
  return out;
}

function demoSkillFileItems(snap: DemoSnapshot): SkillFileItem[] {
  return snap.skillFiles.map((f) => ({
    id: f.id || `skill://${f.name}`,
    path: f.path || f.id || `skill://${f.name}`,
    name: f.name,
    source: "store",
    bytes: f.bytes,
    ...(f.updated_at !== undefined ? { updated_at: f.updated_at } : {}),
  }));
}

export async function fetchSkillFiles(): Promise<SkillFileItem[]> {
  if (isDemoMode()) {
    const items = demoSkillFileItems(demoStore.getState());
    skillFilesStore.setState({ items, loaded: true, unavailable: false });
    return items;
  }
  try {
    const res = await request("GET", "/agt/skill-files");
    const items = normalizeSkillFiles(res.body);
    skillFilesStore.setState({ items, loaded: true, unavailable: false });
    return items;
  } catch {
    skillFilesStore.setState((s) => ({ ...s, loaded: true, unavailable: true }));
    return skillFilesStore.getState().items;
  }
}

export async function fetchSkillFile(name: string): Promise<SkillFileDetail> {
  if (isDemoMode()) {
    const found = demoStore.getState().skillFiles.find((f) => f.name === name);
    if (!found) throw new Error(`Skill file not found: ${name}`);
    return found;
  }
  const res = await request("GET", `/agt/skill-files/${encodeURIComponent(name)}`);
  const o = isObj(res.body) ? res.body : {};
  const resolvedName = asStr(o.name) || name;
  const id = asStr(o.id) || `skill://${resolvedName}`;
  const content = asStr(o.content);
  return {
    id,
    path: id,
    name: resolvedName,
    source: asStr(o.source) || "store",
    bytes: asNum(o.bytes, content.length),
    ...(o.updated_at !== undefined ? { updated_at: asNum(o.updated_at) } : {}),
    content,
  };
}

export async function createSkillFile(name: string, content: string): Promise<SkillFileItem> {
  const cleanName = name.trim();
  if (isDemoMode()) {
    const now = Math.floor(Date.now() / 1000);
    const bytes = new TextEncoder().encode(content).length;
    const entry: SkillFileDetail = {
      id: `skill://${cleanName}`,
      path: `skill://${cleanName}`,
      name: cleanName,
      source: "store",
      bytes,
      updated_at: now,
      content,
    };
    const nextSnap = mutateDemo((s) => ({
      ...s,
      skillFiles: [...s.skillFiles.filter((f) => f.name !== cleanName), entry].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    }));
    skillFilesStore.setState({ items: demoSkillFileItems(nextSnap), loaded: true, unavailable: false });
    return entry;
  }
  const res = await request("POST", "/agt/skill-files", { name: cleanName, content });
  const body = isObj(res.body) ? res.body : {};
  const id = (asStr(body.id) || asStr(body.path) || `skill://${cleanName}`).trim();
  const item: SkillFileItem = {
    id,
    path: id,
    name: (asStr(body.name) || cleanName).trim(),
    source: asStr(body.source) || "store",
    bytes: asNum(body.bytes, content.length),
    ...(body.updated_at !== undefined ? { updated_at: asNum(body.updated_at) } : {}),
  };
  await fetchSkillFiles();
  return item;
}

export async function updateSkillFile(name: string, content: string): Promise<SkillFileItem> {
  const cleanName = name.trim();
  if (isDemoMode()) {
    return createSkillFile(cleanName, content);
  }
  const res = await request("PUT", `/agt/skill-files/${encodeURIComponent(cleanName)}`, { content });
  const body = isObj(res.body) ? res.body : {};
  const id = (asStr(body.id) || asStr(body.path) || `skill://${cleanName}`).trim();
  const item: SkillFileItem = {
    id,
    path: id,
    name: (asStr(body.name) || cleanName).trim(),
    source: asStr(body.source) || "store",
    bytes: asNum(body.bytes, content.length),
    ...(body.updated_at !== undefined ? { updated_at: asNum(body.updated_at) } : {}),
  };
  await fetchSkillFiles();
  return item;
}

export async function deleteSkillFile(name: string): Promise<void> {
  const cleanName = name.trim();
  if (isDemoMode()) {
    const nextSnap = mutateDemo((s) => ({
      ...s,
      skillFiles: s.skillFiles.filter((f) => f.name !== cleanName),
    }));
    skillFilesStore.setState({ items: demoSkillFileItems(nextSnap), loaded: true, unavailable: false });
    return;
  }
  await request("DELETE", `/agt/skill-files/${encodeURIComponent(cleanName)}`);
  await fetchSkillFiles();
}

export async function uploadSkillFile(file: File): Promise<SkillFileItem> {
  const safeName = file.name.trim();
  let content = "";
  try {
    content = await file.text();
  } catch {
    content = "";
  }
  try {
    return await createSkillFile(safeName, content);
  } catch {
    const item: SkillFileItem = { path: `skill://${safeName}`, name: safeName };
    skillFilesStore.setState((s) => ({
      ...s,
      items: s.items.some((x) => x.path === item.path) ? s.items : [...s.items, item],
    }));
    return item;
  }
}

// === Mail accounts (/operator/v1/agt/mail-accounts*) ===

const demoOAuthPolls = new Map<string, number>();

function slugifyMailId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || `mail-${uuid().slice(0, 6)}`;
}

function normalizeMailAccount(raw: unknown): MailAccount {
  const o = isObj(raw) ? raw : {};
  const rawProvider = asStr(o.provider).trim().toLowerCase();
  const provider: MailProvider = VALID_MAIL_PROVIDERS.has(rawProvider as MailProvider)
    ? (rawProvider as MailProvider)
    : "imap";
  const authMode: MailAuthMode = asStr(o.auth_mode).trim().toLowerCase() === "xoauth2" ? "xoauth2" : "login";
  const enabled = o.enabled === undefined ? true : Boolean(o.enabled);
  const rawState = asStr(o.state).trim().toLowerCase();
  const state =
    rawState === "available" || rawState === "disabled" || rawState === "error"
      ? rawState
      : !enabled
        ? "disabled"
        : asStr(o.last_error)
          ? "error"
          : "available";
  return {
    id: asStr(o.id) || asStr(o.name),
    name: asStr(o.name) || asStr(o.id),
    provider,
    imap_host: asStr(o.imap_host),
    login: asStr(o.login),
    auth_mode: authMode,
    default_folder: asStr(o.default_folder) || "INBOX",
    oauth_tenant: asStr(o.oauth_tenant),
    oauth_client_id: asStr(o.oauth_client_id),
    has_password: Boolean(o.has_password),
    has_client_secret: Boolean(o.has_client_secret),
    has_refresh_token: Boolean(o.has_refresh_token),
    enabled,
    state,
    last_error: asStr(o.last_error),
    updated_at: asNum(o.updated_at),
  };
}

export async function fetchMailAccounts(): Promise<MailAccount[]> {
  if (isDemoMode()) return demoStore.getState().mailAccounts;
  const body = await requestWithFallback<{ items?: unknown[]; accounts?: unknown[] } | unknown[]>(
    "GET",
    "/agt/mail-accounts",
    null,
  );
  const rawList = Array.isArray(body) ? body : (body.items ?? body.accounts ?? []);
  return rawList.map(normalizeMailAccount);
}

export function useMailAccounts(): { accounts: MailAccount[]; isPending: boolean } {
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();
  const q = useQuery({
    queryKey: ["agt", "mail-accounts"],
    queryFn: fetchMailAccounts,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  return {
    accounts: demo ? demoSnap.mailAccounts : (q.data ?? []),
    isPending: !demo && q.isPending,
  };
}

export async function createMailAccount(input: MailAccountInput): Promise<MailAccount> {
  if (isDemoMode()) {
    const existing = demoStore.getState().mailAccounts;
    const baseId = input.id?.trim() || slugifyMailId(input.name);
    const id = existing.some((m) => m.id === baseId) ? `${baseId}-${uuid().slice(0, 4)}` : baseId;
    const now = Math.floor(Date.now() / 1000);
    const created: MailAccount = {
      id,
      name: input.name.trim(),
      provider: input.provider,
      imap_host: input.imap_host.trim(),
      login: input.login.trim(),
      auth_mode: input.auth_mode,
      default_folder: input.default_folder.trim() || "INBOX",
      oauth_tenant: input.oauth_tenant.trim(),
      oauth_client_id: input.oauth_client_id.trim(),
      has_password: Boolean(input.password_secret?.trim()),
      has_client_secret: Boolean(input.oauth_client_secret?.trim()),
      has_refresh_token: Boolean(input.oauth_refresh_token?.trim()),
      enabled: input.enabled,
      state: input.enabled ? "available" : "disabled",
      last_error: "",
      updated_at: now,
    };
    mutateDemo((s) => ({
      ...s,
      mailAccounts: [...s.mailAccounts.filter((m) => m.id !== created.id), created],
    }));
    return created;
  }
  const res = await request("POST", "/agt/mail-accounts", input);
  return normalizeMailAccount(res.body);
}

export async function updateMailAccount(id: string, input: Partial<MailAccountInput>): Promise<MailAccount> {
  if (isDemoMode()) {
    const existing = demoStore.getState().mailAccounts.find((m) => m.id === id);
    if (!existing) throw new Error(`Mail account not found: ${id}`);
    const now = Math.floor(Date.now() / 1000);
    const enabled = input.enabled ?? existing.enabled;
    const next: MailAccount = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      provider: input.provider ?? existing.provider,
      imap_host: input.imap_host !== undefined ? input.imap_host.trim() : existing.imap_host,
      login: input.login !== undefined ? input.login.trim() : existing.login,
      auth_mode: input.auth_mode ?? existing.auth_mode,
      default_folder:
        input.default_folder !== undefined ? input.default_folder.trim() || "INBOX" : existing.default_folder,
      oauth_tenant: input.oauth_tenant !== undefined ? input.oauth_tenant.trim() : existing.oauth_tenant,
      oauth_client_id: input.oauth_client_id !== undefined ? input.oauth_client_id.trim() : existing.oauth_client_id,
      has_password: input.clear_password ? false : input.password_secret?.trim() ? true : existing.has_password,
      has_client_secret: input.clear_client_secret
        ? false
        : input.oauth_client_secret?.trim()
          ? true
          : existing.has_client_secret,
      has_refresh_token: input.clear_refresh_token
        ? false
        : input.oauth_refresh_token?.trim()
          ? true
          : existing.has_refresh_token,
      enabled,
      state: enabled ? "available" : "disabled",
      last_error: "",
      updated_at: now,
    };
    mutateDemo((s) => ({
      ...s,
      mailAccounts: s.mailAccounts.map((m) => (m.id === id ? next : m)),
    }));
    return next;
  }
  const res = await request("PUT", `/agt/mail-accounts/${encodeURIComponent(id)}`, input);
  return normalizeMailAccount(res.body);
}

export async function deleteMailAccount(id: string): Promise<void> {
  if (isDemoMode()) {
    mutateDemo((s) => ({ ...s, mailAccounts: s.mailAccounts.filter((m) => m.id !== id) }));
    return;
  }
  await request("DELETE", `/agt/mail-accounts/${encodeURIComponent(id)}`);
}

export async function testMailAccount(id: string): Promise<MailTestResult> {
  if (isDemoMode()) {
    const acc = demoStore.getState().mailAccounts.find((m) => m.id === id);
    if (!acc) return { ok: false, error: "not_found" };
    const now = Math.floor(Date.now() / 1000);
    const folder = acc.default_folder || "INBOX";
    let err = "";
    const isApiOAuth = acc.auth_mode === "xoauth2" && (acc.provider === "microsoft" || acc.provider === "gmail");
    if (!acc.enabled) err = "account_disabled";
    else if (!acc.login.trim() || (!isApiOAuth && !acc.imap_host.trim())) err = "missing_imap_or_login";
    else if (acc.auth_mode === "xoauth2" && !acc.has_refresh_token) err = "missing_refresh_token";
    else if (acc.auth_mode === "login" && !acc.has_password) err = "missing_password";
    const ok = err === "";
    mutateDemo((s) => ({
      ...s,
      mailAccounts: s.mailAccounts.map((m) =>
        m.id === id
          ? {
              ...m,
              state: ok ? "available" : m.enabled ? "error" : "disabled",
              last_error: ok ? "" : err,
              updated_at: now,
            }
          : m,
      ),
    }));
    return ok ? { ok: true, folder } : { ok: false, error: err };
  }
  const res = await request("POST", `/agt/mail-accounts/${encodeURIComponent(id)}/test`, {});
  const o = isObj(res.body) ? res.body : {};
  const err = asStr(o.error);
  const folder = asStr(o.folder);
  return {
    ok: Boolean(o.ok),
    ...(err ? { error: err } : {}),
    ...(folder ? { folder } : {}),
  };
}

function markDemoMailAccountAuthorized(accountId: string | undefined, token: string): MailOAuthPollResult {
  if (accountId) {
    const now = Math.floor(Date.now() / 1000);
    mutateDemo((s) => ({
      ...s,
      mailAccounts: s.mailAccounts.map((m) =>
        m.id === accountId
          ? {
              ...m,
              has_refresh_token: true,
              state: m.enabled ? "available" : "disabled",
              last_error: "",
              updated_at: now,
            }
          : m,
      ),
    }));
    return { status: "authorized", saved: true, refresh_token: token };
  }
  return { status: "authorized", saved: false, refresh_token: token };
}

function parseMailOAuthPollResult(body: unknown): MailOAuthPollResult {
  const o = isObj(body) ? body : {};
  const rawStatus = asStr(o.status).trim().toLowerCase();
  const status: MailOAuthPollStatus = VALID_MAIL_POLL_STATUS.has(rawStatus as MailOAuthPollStatus)
    ? (rawStatus as MailOAuthPollStatus)
    : "error";
  const err = asStr(o.error);
  const refreshToken = asStr(o.refresh_token);
  return {
    status,
    ...(err ? { error: err } : {}),
    ...(o.saved !== undefined ? { saved: Boolean(o.saved) } : {}),
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
  };
}

export async function startMailOAuth(params: {
  provider: MailOAuthProvider;
  client_id: string;
  client_secret?: string;
  tenant?: string;
  account_id?: string;
  redirect_uri?: string;
}): Promise<MailOAuthStartResult> {
  if (isDemoMode()) {
    if (params.provider === "gmail") {
      const state = `demo-gmail-${uuid()}`;
      const origin = typeof globalThis.location !== "undefined" ? globalThis.location.origin : "https://localhost";
      const redirectUri = params.redirect_uri?.trim() || `${origin}/operator/v1/agt/mail-accounts/oauth/callback`;
      const query = new URLSearchParams({
        client_id: params.client_id,
        redirect_uri: redirectUri,
        response_type: "code",
        access_type: "offline",
        prompt: "consent",
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        state,
      });
      demoOAuthPolls.set(state, 0);
      return {
        flow: "auth_code",
        state,
        auth_url: `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`,
        redirect_uri: redirectUri,
        expires_in: 600,
        interval: 2,
      };
    }
    const deviceCode = `demo-dc-${uuid()}`;
    const partA = shortHash(deviceCode).slice(0, 4).toUpperCase();
    const partB = shortHash(params.client_id || "ms")
      .slice(0, 4)
      .toUpperCase();
    const userCode = `${partA}-${partB}`;
    const verificationUri = "https://microsoft.com/devicelogin";
    demoOAuthPolls.set(deviceCode, 0);
    return {
      flow: "device_code",
      device_code: deviceCode,
      user_code: userCode,
      verification_uri: verificationUri,
      message: `Open ${verificationUri} and enter code ${userCode}`,
      expires_in: 900,
      interval: 2,
    };
  }
  const payload: Record<string, string> = {
    provider: params.provider,
    client_id: params.client_id,
    ...(params.client_secret ? { client_secret: params.client_secret } : {}),
    ...(params.provider === "microsoft" ? { tenant: params.tenant || "common" } : {}),
    ...(params.account_id ? { account_id: params.account_id } : {}),
    ...(params.redirect_uri ? { redirect_uri: params.redirect_uri } : {}),
  };
  const res = await request("POST", "/agt/mail-accounts/oauth/start", payload);
  const o = isObj(res.body) ? res.body : {};
  const flow = asStr(o.flow).trim().toLowerCase();
  if (flow === "auth_code" || (params.provider === "gmail" && asStr(o.auth_url) !== "")) {
    return {
      flow: "auth_code",
      state: asStr(o.state),
      auth_url: asStr(o.auth_url),
      redirect_uri: asStr(o.redirect_uri) || params.redirect_uri || "",
      expires_in: asNum(o.expires_in, 600),
      interval: Math.max(2, asNum(o.interval, 3)),
    };
  }
  return {
    flow: "device_code",
    device_code: asStr(o.device_code),
    user_code: asStr(o.user_code),
    verification_uri: asStr(o.verification_uri) || "https://microsoft.com/devicelogin",
    message: asStr(o.message),
    expires_in: asNum(o.expires_in, 900),
    interval: Math.max(2, asNum(o.interval, 5)),
  };
}

export async function pollMailOAuth(params: {
  provider: MailOAuthProvider;
  client_id?: string;
  tenant?: string;
  device_code?: string;
  state?: string;
  account_id?: string;
}): Promise<MailOAuthPollResult> {
  if (isDemoMode()) {
    const key = params.provider === "gmail" ? (params.state ?? "") : (params.device_code ?? "");
    if (!key) return { status: "error", error: "missing_oauth_session" };
    const count = (demoOAuthPolls.get(key) ?? 0) + 1;
    demoOAuthPolls.set(key, count);
    const requiredPolls = params.provider === "gmail" ? 3 : 2;
    if (count < requiredPolls) return { status: "pending" };
    demoOAuthPolls.delete(key);
    const token = params.provider === "gmail" ? `demo_gmail_rt_${shortHash(key)}` : `demo_ms_rt_${shortHash(key)}`;
    return markDemoMailAccountAuthorized(params.account_id, token);
  }
  const payload: Record<string, string> = {
    provider: params.provider,
    ...(params.client_id ? { client_id: params.client_id } : {}),
    ...(params.tenant ? { tenant: params.tenant } : {}),
    ...(params.device_code ? { device_code: params.device_code } : {}),
    ...(params.state ? { state: params.state } : {}),
    ...(params.account_id ? { account_id: params.account_id } : {}),
  };
  const res = await request("POST", "/agt/mail-accounts/oauth/poll", payload);
  return parseMailOAuthPollResult(res.body);
}

export async function exchangeMailOAuthCode(params: {
  provider: "gmail";
  state?: string;
  code: string;
  client_id?: string;
  client_secret?: string;
  redirect_uri?: string;
  account_id?: string;
}): Promise<MailOAuthPollResult> {
  if (isDemoMode()) {
    const raw = params.code.trim();
    if (!raw) return { status: "error", error: "missing_code" };
    let code = raw;
    if (raw.includes("://") || raw.includes("code=")) {
      try {
        const parsed = new URL(raw.includes("://") ? raw : `https://localhost/?${raw.replace(/^\?/, "")}`);
        code = parsed.searchParams.get("code")?.trim() || raw;
      } catch {
        code = raw;
      }
    }
    if (params.state) demoOAuthPolls.delete(params.state);
    const token = `demo_gmail_rt_${shortHash(code)}`;
    return markDemoMailAccountAuthorized(params.account_id, token);
  }
  const payload: Record<string, string> = {
    provider: params.provider,
    code: params.code,
    ...(params.state ? { state: params.state } : {}),
    ...(params.client_id ? { client_id: params.client_id } : {}),
    ...(params.client_secret ? { client_secret: params.client_secret } : {}),
    ...(params.redirect_uri ? { redirect_uri: params.redirect_uri } : {}),
    ...(params.account_id ? { account_id: params.account_id } : {}),
  };
  const res = await request("POST", "/agt/mail-accounts/oauth/exchange", payload);
  return parseMailOAuthPollResult(res.body);
}
