import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { createAction } from "../../../core/api/action";
import { createUnits, deleteUnit, getUnit, patchUnit, runUnitAction } from "../../../core/api/gen/contract";
import type { Unit, UnitPatch, UnitsCreateRequest, UnitsCreateResult } from "../../../core/api/gen/contract.schemas";
import type {
  AgentAccount1Properties,
  AgentAccount1Status,
  AgentGitAccount1Properties,
  AgentGitAccount1Status,
  AgentQuestion1Properties,
  AgentSkill1Properties,
  AgentSkill1Status,
} from "../../../core/api/gen/profiles.schemas";
import { ApiError } from "../../../core/api/problem";
import { ifMatch } from "../../../core/api/request";
import { canDelete, hasAbility } from "../../../core/kinds/abilities";
import { systemFor } from "../../../core/kinds/rights";
import type { System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { hasWork } from "../../../core/kinds/work";
import { unitsQuery } from "../../../core/units/lists";
import { kindsWith } from "../catalog";
import type {
  AgtQuestion,
  AiAccount,
  AiAccountInput,
  AiAccountState,
  GitAccount,
  GitAccountInput,
  SkillFile,
} from "./types";

// Учётные записи, навыки и вопросы агентов — объекты склада: профили agent.*/1 (api/README.md, «Профили агентов»)

export const AGENT = {
  ai: "agent.account/1",
  git: "agent.gitAccount/1",
  skill: "agent.skill/1",
  question: "agent.question/1",
} as const;
type AgentProfile = (typeof AGENT)[keyof typeof AGENT];

const NONE: readonly Unit[] = [];
const kindsOf = (system: Pick<System, "kinds">, profile: string) =>
  (hasWork(system) && kindsWith(system.kinds, [profile])) || [];

/** Что вошедший может сделать с объектом: и система это умеет, и самому объекту не запретила. */
export interface Rights {
  edit: boolean;
  remove: boolean;
  act: (action: string) => boolean;
}
const NOTHING: Rights = { edit: false, remove: false, act: () => false };
export function rightsOf(system: System, unit: Unit): Rights {
  const own = systemFor(system, unit);
  return {
    edit: own.can("patchUnit"),
    remove: own.can("deleteUnit") && canDelete(own, unit.kind),
    act: (id) => own.can("runUnitAction") && own.kinds.get(unit.kind)?.actions?.some((a) => a.id === id) === true,
  };
}
/** Вид, объект которого можно завести: сам по себе, без родителя. */
const creatableKind = (system: System, profile: AgentProfile) =>
  system.can("createUnits")
    ? kindsOf(system, profile).find(
        (kind) => hasAbility(system, kind, "create") && system.kinds.get(kind)?.createParents?.includes(null),
      )
    : undefined;

export interface AgentUnits {
  /** Система объявила вид с этим профилем */
  known: boolean;
  units: readonly Unit[];
  loading: boolean;
  /** Почему список не прочитан */
  error: unknown;
}
export function useAgentUnits(profile: AgentProfile): AgentUnits {
  const system = useSystem();
  const kinds = kindsOf(system, profile);
  const known = kinds.length > 0 && system.can("listUnits");
  const { data, error, isPending } = useQuery({ ...unitsQuery({ kind: kinds.join(",") }), enabled: known });
  return { known, units: data ?? NONE, loading: known && isPending, error: data ? null : error };
}

const props = <T>(u: Unit) => u.properties as Partial<T>;
const observed = <T>(u: Unit) => (u.status?.observed ?? {}) as Partial<T>;
const seconds = (iso: string | null | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : 0);

const AI_STATE: Readonly<Record<NonNullable<AgentAccount1Status["state"]>, AiAccountState>> = {
  available: "ready",
  busy: "busy",
  exhausted: "cooldown",
  draining: "drain",
  disabled: "disabled",
  auth_error: "auth_error",
};
export function aiOf(u: Unit): AiAccount {
  const p = props<AgentAccount1Properties>(u);
  const o = observed<AgentAccount1Status>(u);
  return {
    uid: u.uid,
    version: u.version,
    name: u.name,
    vendor: p.vendor as AiAccount["vendor"],
    kind: p.accessKind ?? "api_key",
    engine: (p.engine ?? "api") as AiAccount["engine"],
    holder: p.holder ?? "",
    plan: p.plan ?? "",
    auth_method: p.authMethod ?? "key",
    auth_username: p.login ?? "",
    has_secret: u.secrets?.["secret"] === true,
    has_password: u.secrets?.["password"] === true,
    enabled: p.enabled !== false,
    drain: p.drain === true,
    max_concurrent: p.maxConcurrent ?? 1,
    priority: p.priority ?? 100,
    cooldown_sec: p.cooldownSec ?? 300,
    default_model: p.defaultModel ?? "",
    allowed_models: p.allowedModels ?? [],
    base_url: p.baseUrl ?? "",
    proxy_url: p.proxyUrl ?? "",
    server: p.serverId ?? "",
    profile_dir: p.profileDir ?? "",
    worker_labels: p.workerLabels ?? [],
    daily_token_limit: p.dailyTokenLimit ?? 0,
    monthly_token_limit: p.monthlyTokenLimit ?? 0,
    state: AI_STATE[o.state ?? "available"],
    in_flight: o.sessions ?? 0,
    quota_remaining: o.quotaRemaining ?? -1,
    quota_source: o.quotaSource ?? "",
    cooldown_until: seconds(o.exhaustedUntil),
    usage: { tokens: o.usedTokens ?? 0, turns: o.usedTurns ?? 0 },
    available_models: o.availableModels ?? [],
    last_error: o.lastError ?? "",
  };
}
/** Поля формы в свойства профиля. Секрет — только введённый: пустое поле оставляет сохранённый. */
function aiProps(i: Partial<AiAccountInput>): Partial<AgentAccount1Properties> {
  const all = {
    vendor: i.vendor,
    accessKind: i.kind,
    engine: i.engine,
    authMethod: i.auth_method,
    login: i.auth_username,
    secret: i.auth_secret,
    password: i.auth_password_secret,
    holder: i.holder,
    plan: i.plan,
    enabled: i.enabled,
    drain: i.drain,
    maxConcurrent: i.max_concurrent,
    priority: i.priority,
    cooldownSec: i.cooldown_sec,
    defaultModel: i.default_model,
    allowedModels: i.allowed_models,
    baseUrl: i.base_url,
    proxyUrl: i.proxy_url,
    serverId: i.server === undefined ? undefined : i.server || null,
    profileDir: i.profile_dir,
    workerLabels: i.worker_labels,
    dailyTokenLimit: i.daily_token_limit,
    monthlyTokenLimit: i.monthly_token_limit,
  };
  return given(all);
}
const given = (all: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));

export function gitOf(u: Unit): GitAccount {
  const p = props<AgentGitAccount1Properties>(u);
  const o = observed<AgentGitAccount1Status>(u);
  return {
    uid: u.uid,
    version: u.version,
    name: u.name,
    host: p.host ?? "",
    protocol: p.protocol ?? "ssh",
    auth_kind: p.accessKind ?? "ssh_key",
    username: p.login ?? "",
    has_secret: u.secrets?.["secret"] === true,
    fingerprint: o.fingerprint ?? "",
    public_key: o.publicKey ?? "",
    known_hosts: p.knownHosts ?? "",
    scope_repos: p.repos ?? [],
    access_level: p.accessLevel ?? "read",
    author_name: p.authorName ?? "",
    author_email: p.authorEmail ?? "",
    workspace_dir: p.workspaceDir ?? "",
    network_timeout_sec: p.networkTimeoutSec ?? 60,
    enabled: p.enabled !== false,
    last_probe_ok: o.checkOk ?? null,
    last_error: o.lastError ?? "",
  };
}
function gitProps(i: Partial<GitAccountInput>): Partial<AgentGitAccount1Properties> {
  return given({
    host: i.host,
    protocol: i.protocol,
    accessKind: i.auth_kind,
    login: i.username,
    secret: i.auth_secret,
    passphrase: i.ssh_passphrase_secret,
    knownHosts: i.known_hosts,
    repos: i.scope_repos,
    accessLevel: i.access_level,
    authorName: i.author_name,
    authorEmail: i.author_email,
    workspaceDir: i.workspace_dir,
    networkTimeoutSec: i.network_timeout_sec,
    enabled: i.enabled,
  });
}

/** В параметрах задания навык записан ссылкой skill://имя */
export const skillPath = (name: string) => `skill://${name}`;
export function skillOf(u: Unit): SkillFile {
  return {
    uid: u.uid,
    version: u.version,
    path: skillPath(u.name),
    name: u.name,
    content: props<AgentSkill1Properties>(u).content ?? "",
    bytes: observed<AgentSkill1Status>(u).bytes ?? 0,
  };
}

export function questionOf(u: Unit): AgtQuestion {
  const p = props<AgentQuestion1Properties>(u);
  return {
    uid: u.uid,
    type: p.type ?? "question",
    to: p.to ?? "person",
    title: u.name,
    body: p.text ?? "",
    recommendation: p.recommendation ?? "",
    why: p.why ?? "",
    questioner: p.asker ?? "",
    refs: p.refs ?? [],
    command: p.command ?? "",
    work_uid: p.workId ?? "",
    opened_at: p.openedAt ? Date.parse(p.openedAt) : null,
  };
}
/** Самый старый первым; без времени — в конце: сказать, сколько он ждёт, нельзя. */
export const oldestFirst = (a: AgtQuestion, b: AgtQuestion) => (a.opened_at ?? Infinity) - (b.opened_at ?? Infinity);

/** В том порядке, в каком их берут агенты: меньше число — раньше. */
export function useAiAccounts() {
  const { items, ...state } = useList(AGENT.ai, aiOf);
  return { ...state, items: useMemo(() => items.toSorted((a, b) => a.priority - b.priority), [items]) };
}
export const useGitAccounts = () => useList(AGENT.git, gitOf);
export const useSkills = () => useList(AGENT.skill, skillOf);
export const useQuestions = () => useList(AGENT.question, questionOf);
function useList<T>(profile: AgentProfile, read: (u: Unit) => T) {
  const system = useSystem();
  const { units, ...state } = useAgentUnits(profile);
  return {
    ...state,
    items: useMemo(() => units.map(read), [units, read]),
    canCreate: creatableKind(system, profile) !== undefined,
    rights: (uid: string): Rights => {
      const unit = units.find((u) => u.uid === uid);
      return unit ? rightsOf(system, unit) : NOTHING;
    },
  };
}

export interface CheckResult {
  ok: boolean;
  latencyMs?: number | null;
  error?: string | null;
}
/** Адрес сменился, а сохранённый секрет к нему не годится: человек вводит его заново (x-bound-to). */
export class NeedSecret extends Error {}
/** Объект изменили, пока была открыта форма. Повтор уйдёт с новой версией: человек уже знает, что пишет поверх. */
export class ChangedMeanwhile extends Error {}

// Повтор после обрыва уходит с прежним ключом: второго объекта сервер не заведёт
const make = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));
/** Запись объектов агентов. Отказ — исключение: его словами говорит useProblemText. */
export function useAgentWrites() {
  const system = useSystem();
  const client = useQueryClient();
  // Область новой записи: там же, где задания
  const domains = kindsOf(system, "core.domain/1");
  const { data: areas } = useQuery({ ...unitsQuery({ kind: domains.join(",") }), enabled: domains.length > 0 });
  const domainId = areas?.[0]?.uid;
  // Поток скажет о правке и сам, но окно закрывается раньше
  const reread = () => client.invalidateQueries({ queryKey: ["units", "all"] });

  /** Версия, которую держит форма, → нынешняя: после отказа «объект изменился» */
  const newer = useRef(new Map<string, string>());

  const create = async (profile: AgentProfile, name: string, properties: Record<string, unknown>) => {
    const kind = creatableKind(system, profile) ?? "";
    const { failed } = await make({ items: [{ kind, name, properties, ...(domainId && { domainId }) }] });
    const [no] = failed;
    if (no) throw new ApiError(422, no as unknown as ApiError["problem"]);
    await reread();
  };
  const patch = async (unit: { uid: string; version: string }, body: UnitPatch) => {
    // Менять нечего: пустая правка подняла бы версию
    if (body.name === undefined && !Object.keys(body.properties ?? {}).length) return;
    const seen = `${unit.uid}@${unit.version}`;
    try {
      await patchUnit(unit.uid, body, undefined, ifMatch(newer.current.get(seen) ?? unit.version));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.problem?.params?.["keyword"] === "x-bound-to") throw new NeedSecret();
      if (e.problem?.code !== "VERSION_MISMATCH") throw e;
      newer.current.set(seen, (await getUnit(unit.uid)).version);
      await reread();
      throw new ChangedMeanwhile();
    }
    await reread();
  };
  return {
    createAi: (i: AiAccountInput) => create(AGENT.ai, i.name, aiProps(i)),
    patchAi: (a: AiAccount, i: Partial<AiAccountInput>) => patch(a, { properties: aiProps(i) }),
    createGit: (i: GitAccountInput) => create(AGENT.git, i.name, gitProps(i)),
    patchGit: (a: GitAccount, i: Partial<GitAccountInput>) =>
      patch(a, { ...(i.name !== undefined && i.name !== a.name && { name: i.name }), properties: gitProps(i) }),
    createSkill: (name: string, content: string) => create(AGENT.skill, name, { content }),
    patchSkill: (f: SkillFile, content: string) => patch(f, { properties: { content } }),
    /** После отсчёта: версию берём нынешнюю. Объекта уже нет — удалять нечего. */
    remove: async (profile: AgentProfile, uid: string) => {
      const units = await client.query(unitsQuery({ kind: kindsOf(system, profile).join(",") }));
      const unit = units.find((u) => u.uid === uid);
      if (unit) await deleteUnit(uid, undefined, ifMatch(unit.version));
      await reread();
    },
    check: async (uid: string, params: Record<string, unknown> = {}): Promise<CheckResult> => {
      const done = await runUnitAction(uid, "check", { params });
      await reread();
      return ("result" in done ? done.result : { ok: false }) as unknown as CheckResult;
    },
    answer: async (uid: string, answer: "agree" | "other" | "allow" | "deny", text?: string) => {
      await runUnitAction(uid, "answer", { params: { answer, ...(text && { text }) } });
      await reread();
    },
  };
}
