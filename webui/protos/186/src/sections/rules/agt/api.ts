import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { ifMatch } from "../../../core/api/request";
import { request } from "../../../core/api/send";
import { embedded } from "../../../core/place/place";
import { uuid } from "../../../core/uuid";
import rawDemo from "./demoData.json";
import type {
  AgtCliSession,
  AgtKpiRow,
  AgtOverviewData,
  AgtQuestion,
  AgtWork,
  AgtWorkRun,
  AgtWorkStep,
  AssistantConfig,
  AssistantConfigInput,
  CliFeedItem,
  CliSessionState,
  InferModelOption,
  WorkState,
} from "./types";

const STORAGE_KEY = "consolem.proto186.agt.v2";

interface DemoSnapshot {
  overview: AgtOverviewData;
  assistantConfig: AssistantConfig;
  inferModels: InferModelOption[];
  answeredLog: string[];
}

function defaultSnapshot(): DemoSnapshot {
  const base = structuredClone(rawDemo) as Omit<DemoSnapshot, "answeredLog">;
  return {
    ...base,
    answeredLog: [],
  };
}

function loadSnapshot(): DemoSnapshot {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSnapshot();
    const parsed = JSON.parse(raw) as Partial<DemoSnapshot>;
    if (!parsed.overview || !parsed.assistantConfig) {
      return defaultSnapshot();
    }
    const base = defaultSnapshot();
    return {
      overview: parsed.overview,
      assistantConfig: parsed.assistantConfig,
      inferModels: Array.isArray(parsed.inferModels) ? parsed.inferModels : base.inferModels,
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

function assistantSourceSummary(snap: DemoSnapshot): string {
  const cfg = snap.assistantConfig;
  if (cfg.source_kind === "infer") {
    const m = snap.inferModels.find((x) => x.id === cfg.model_id);
    return `infer:${cfg.model_id ?? ""}${m ? ` (${m.model})` : ""}`;
  }
  return [cfg.account_id, cfg.default_model].filter(Boolean).join(" · ");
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

function normalizeWorks(rawList: unknown): AgtWork[] {
  if (!Array.isArray(rawList)) return [];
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
      ? (raw.steps as unknown[]).filter(isObj).map((st) => ({
          uid: asStr(st.uid) || asStr(st.id),
          id: asStr(st.id) || asStr(st.uid),
          name: asStr(st.name) || asStr(st.id),
          kind: asStr(st.kind),
          state: normalizeWorkState(st.state),
          ...(asStr(st.summary) ? { summary: asStr(st.summary) } : {}),
          ...(asStr(st.now) ? { now: asStr(st.now) } : {}),
          ...(asStr(st.checker) ? { checker: asStr(st.checker) } : {}),
          ...(asStr(st.writer_sees) ? { writer_sees: asStr(st.writer_sees) } : {}),
        }))
      : [];
    const subject = asStr(props.subject);
    const summary = asStr(props.summary);
    const now = asStr(obs?.now ?? props.now);
    const next = asStr(obs?.next ?? props.next);
    const scenario = asStr(props.scenario);
    const scenarioStep = asStr(props.scenario_step);
    const scenarioSteps = Array.isArray(props.scenario_steps) ? asStrList(props.scenario_steps) : undefined;
    const createdBy = asStr(props.created_by);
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

function normalizeCliSessions(rawList: unknown): AgtCliSession[] {
  if (!Array.isArray(rawList)) return [];
  const out: AgtCliSession[] = [];
  for (const raw of rawList) {
    if (!isObj(raw)) continue;
    const id = asStr(raw.id) || asStr(raw.cli_session_id);
    const engine = asStr(raw.engine);
    const model = asStr(raw.model);
    const sourceLabel = asStr(raw.source_label) || (model ? `${engine} · ${model}` : engine);
    const workUid = asStr(raw.work_uid) || asStr(raw.work);
    const why = asStr(raw.why);
    const rawUsage = Array.isArray(raw.usage) ? raw.usage : [];
    const usage: [number, number, number] = [asNum(rawUsage[0]), asNum(rawUsage[1]), asNum(rawUsage[2])];
    const rawFeed = Array.isArray(raw.feed) ? raw.feed : [];
    const feed: CliFeedItem[] = rawFeed.filter(isObj).map((it, idx) => ({
      ...(it as unknown as CliFeedItem),
      id: asStr(it.id) || `${id}-f-${idx}`,
    }));
    out.push({
      id,
      name: asStr(raw.name) || id,
      role: asStr(raw.role),
      engine,
      ...(sourceLabel ? { source_label: sourceLabel } : {}),
      state: normalizeCliState(raw.state),
      ...(raw.auto !== undefined ? { auto: Boolean(raw.auto) } : {}),
      ...(raw.human !== undefined ? { human: Boolean(raw.human) } : {}),
      ...(workUid ? { work_uid: workUid } : {}),
      ...(why ? { why } : {}),
      usage,
      ...(raw.stream_cursor !== undefined ? { stream_cursor: asNum(raw.stream_cursor) } : {}),
      feed,
    });
  }
  return out;
}

function normalizeAssistantConfig(raw: unknown): AssistantConfig {
  const o = isObj(raw) ? raw : {};
  const sourceKind = asStr(o.source_kind) === "account" ? "account" : "infer";
  const accountId = asStr(o.account_id).trim();
  const modelId = asStr(o.model_id).trim();
  const version = asStr(o.version);
  return {
    source_kind: sourceKind,
    account_id: accountId || null,
    model_id: modelId || null,
    default_model: asStr(o.default_model),
    workspace_root: asStr(o.workspace_root),
    idle_timeout_sec: asNum(o.idle_timeout_sec, 600),
    plan_confirm_mode: asStr(o.plan_confirm_mode) === "read_only" ? "read_only" : "draft_confirm",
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
  return {
    works: normalizeWorks(data.works),
    runs: normalizeRuns(data.runs),
    kpis: normalizeKpis(rawKpis),
    cli_sessions: normalizeCliSessions(rawCliSessions),
    closed_window_hours: asNum(data.closed_window_hours, 24),
  };
}

/** ЗАГЛУШКА: на вопрос работы ответили — она идёт дальше; запрос сессии CLI закрыт. Вопросы — уже объекты склада. */
export function answeredInDemo(q: AgtQuestion, line: string, allow: boolean) {
  if (!isDemoMode()) return;
  const session = demoStore.getState().overview.cli_sessions.find((c) => c.name === q.questioner);
  const ask = session?.feed.find((it) => it.t === "ask" && it.cmd === q.command && !it.answer);
  if (session && ask?.t === "ask") void replyCliApproval(session.id, ask.qid, allow);
  mutateDemo((s) => ({
    ...s,
    answeredLog: [line, ...s.answeredLog],
    overview: {
      ...s.overview,
      works: s.overview.works.map((w) =>
        w.uid === q.work_uid && w.state === "waiting"
          ? {
              ...w,
              state: "running",
              steps: w.steps.map((st) => (st.state === "waiting" ? { ...st, state: "done" } : st)),
            }
          : w,
      ),
    },
  }));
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
    mutateDemo((s) => ({
      ...s,
      overview: {
        ...s.overview,
        cli_sessions: s.overview.cli_sessions.map((c) =>
          c.id === sessionId
            ? {
                ...c,
                state: "idle",
                feed: [
                  ...c.feed.map((it) => (it.t === "tool" && it.run ? { ...it, run: false, stop: true } : it)),
                  { id: uuid(), t: "sys", text: "Turn interrupted by operator." },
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
    `/agt/cli-sessions/${encodeURIComponent(sessionId)}/interrupt`,
    `/cli-sessions/${encodeURIComponent(sessionId)}/interrupt`,
    {},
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

// === Ассистент ===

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
                  engine: next.source_kind === "infer" ? "infer" : c.engine,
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
