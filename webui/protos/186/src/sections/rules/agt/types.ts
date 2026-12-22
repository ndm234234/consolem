export type WorkState =
  "running" | "idle" | "waiting" | "paused" | "queued" | "done" | "closed" | "final" | "rejected" | "cancelled";

export interface AgtWorkStep {
  uid: string;
  id: string;
  name: string;
  kind: string;
  state: WorkState;
  summary?: string;
  now?: string;
  checker?: string;
  writer_sees?: string;
}

export interface AgtWorkRun {
  uid: string;
  work_id: string;
  name: string;
  executor: string;
  status: WorkState;
  doing?: string;
  task?: string;
  model?: string;
  budget?: string;
  used_tokens: number;
  turn_count: number;
}

export interface AgtWork {
  uid: string;
  id: string;
  name: string;
  kind: string;
  state: WorkState;
  subject?: string;
  summary?: string;
  now?: string;
  next?: string;
  scenario?: string;
  scenario_step?: string;
  scenario_at?: number;
  scenario_steps?: string[];
  created_by?: string;
  ended_attempts?: number;
  closed_at?: number;
  human_intervened?: boolean;
  steps: AgtWorkStep[];
}

export interface AgtQuestion {
  uid: string;
  /** permission — агент просит разрешить команду */
  type: "question" | "permission";
  to: "person" | "agent";
  title: string;
  body: string;
  recommendation: string;
  why: string;
  questioner: string;
  refs: readonly string[];
  command: string;
  work_uid: string;
  /** Когда агент спросил, мс; null — система не сказала */
  opened_at: number | null;
}

export interface AgtKpiRow {
  uid: string;
  work_id: string;
  name: string;
  route: string;
  human_stops: number;
  human_wait_s: number;
  override_rate: number;
  wall_s: number;
  active_s: number;
  review_waves: number;
  rejected_findings_rate: number;
  escaped_defects: number;
  defect_origin: string;
  human_intervened: boolean;
  tokens_by_stage: string;
}

export type CliSessionState =
  "waking" | "waiting_account" | "idle" | "running" | "interrupting" | "waiting_answer" | "failed" | "closed";

export type CliFeedItem =
  | { id: string; t: "user"; text: string }
  | { id: string; t: "agent"; text: string }
  | { id: string; t: "think"; text: string }
  | {
      id: string;
      t: "tool";
      name: string;
      arg?: string;
      run?: boolean;
      stop?: boolean;
      ok?: boolean;
      sec?: number;
      out?: string;
    }
  | { id: string; t: "diff"; files: [string, number, number][] }
  | { id: string; t: "steps"; items: [string, boolean][] }
  | { id: string; t: "ask"; qid: string; tool: string; cmd: string; why?: string; answer?: "allow" | "deny" }
  | { id: string; t: "sys"; text: string };

export interface AgtCliSession {
  id: string;
  name: string;
  role: string;
  engine: string;
  source_label?: string;
  state: CliSessionState;
  auto?: boolean;
  human?: boolean;
  work_uid?: string;
  why?: string;
  usage: [number, number, number];
  stream_cursor?: number;
  feed: CliFeedItem[];
}

export interface AgtOverviewData {
  works: AgtWork[];
  runs: AgtWorkRun[];
  kpis: AgtKpiRow[];
  cli_sessions: AgtCliSession[];
  closed_window_hours: number;
}

export type AiVendor = "anthropic" | "openai" | "google" | "minimax" | "openrouter" | "custom";
export type AiAccountKind = "oauth_cli" | "api_key";
export type AiAuthMethod = "profile" | "key" | "password";
export type AiEngine = "api" | "claude" | "codex" | "agy" | "gemini";
export type AiAccountState = "ready" | "busy" | "cooldown" | "drain" | "disabled" | "auth_error";
export type AiQuotaSource = "provider" | "daily_limit" | "monthly_limit" | "";

export interface AiAccountUsage {
  tokens: number;
  turns: number;
}

export interface AiAccount {
  uid: string;
  version: string;
  name: string;
  vendor: AiVendor;
  kind: AiAccountKind;
  engine: AiEngine;
  holder: string;
  plan: string;
  auth_method: AiAuthMethod;
  auth_username: string;
  has_secret: boolean;
  has_password: boolean;
  enabled: boolean;
  drain: boolean;
  max_concurrent: number;
  priority: number;
  cooldown_sec: number;
  default_model: string;
  allowed_models: string[];
  base_url: string;
  proxy_url: string;
  server: string;
  profile_dir: string;
  worker_labels: string[];
  daily_token_limit: number;
  monthly_token_limit: number;
  state: AiAccountState;
  in_flight: number;
  quota_remaining: number;
  quota_source: AiQuotaSource;
  cooldown_until: number;
  usage: AiAccountUsage;
  available_models: string[];
  last_error: string;
}

export interface AiAccountInput {
  name: string;
  vendor: AiVendor;
  kind: AiAccountKind;
  engine: AiEngine;
  holder: string;
  plan: string;
  auth_method: AiAuthMethod;
  auth_username?: string;
  /** null стирает сохранённый */
  auth_secret?: string | null;
  auth_password_secret?: string | null;
  enabled: boolean;
  drain: boolean;
  max_concurrent: number;
  priority: number;
  cooldown_sec: number;
  default_model: string;
  allowed_models: string[];
  base_url: string;
  proxy_url: string;
  server: string;
  profile_dir: string;
  worker_labels: string[];
  daily_token_limit: number;
  monthly_token_limit: number;
}

export interface InferModelOption {
  id: string;
  name: string;
  mode: "local" | "cloud_api";
  model: string;
  enabled: boolean;
  chat_enabled: boolean;
  models_dir?: string;
  models?: string[];
}

export type GitProtocol = "ssh" | "https";
export type GitAuthKind = "ssh_key" | "pat_token";
export type GitAccessLevel = "read" | "write_branch" | "push_main";

export interface GitAccount {
  uid: string;
  version: string;
  name: string;
  host: string;
  protocol: GitProtocol;
  auth_kind: GitAuthKind;
  username: string;
  has_secret: boolean;
  fingerprint: string;
  public_key: string;
  known_hosts: string;
  scope_repos: string[];
  access_level: GitAccessLevel;
  author_name: string;
  author_email: string;
  workspace_dir: string;
  network_timeout_sec: number;
  enabled: boolean;
  last_probe_ok: boolean | null;
  last_error: string;
}

export interface GitAccountInput {
  name: string;
  host: string;
  protocol: GitProtocol;
  auth_kind: GitAuthKind;
  username: string;
  auth_secret?: string;
  ssh_passphrase_secret?: string;
  known_hosts: string;
  scope_repos: string[];
  access_level: GitAccessLevel;
  author_name: string;
  author_email: string;
  workspace_dir: string;
  network_timeout_sec: number;
  enabled: boolean;
}

export interface SkillFile {
  uid: string;
  version: string;
  path: string;
  name: string;
  bytes: number;
  content: string;
}

export type AssistantSourceKind = "account" | "infer";
export type PlanConfirmMode = "draft_confirm" | "read_only";

export interface AssistantConfig {
  source_kind: AssistantSourceKind;
  account_id: string | null;
  model_id: string | null;
  default_model: string;
  workspace_root: string;
  idle_timeout_sec: number;
  plan_confirm_mode: PlanConfirmMode;
  version?: string;
  updated_at?: number;
}

export type AssistantConfigInput = Omit<AssistantConfig, "version" | "updated_at">;
