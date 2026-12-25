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
  has_cli?: boolean;
  cli_engine?: string;
  cli_model?: string;
  evidence_key?: string;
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
  live_events?: number;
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
  has_cli?: boolean;
  cli_engine?: string;
  cli_model?: string;
  evidence_key?: string;
  steps: AgtWorkStep[];
}

export interface AgtQuestion {
  uid: string;
  work_uid: string;
  work_id: string;
  to: "person" | "agent";
  title: string;
  body: string;
  recommendation?: string;
  why?: string;
  kind?: string;
  questioner?: string;
  refs?: string;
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
  pty?: boolean;
  live?: boolean;
  work_uid?: string;
  why?: string;
  can_resume?: boolean;
  resumed_from?: string;
  usage: [number, number, number];
  stream_cursor?: number;
  feed: CliFeedItem[];
}

export interface CliPtyChunk {
  id: string;
  state: string;
  live: boolean;
  offset: number;
  next_offset: number;
  data_b64: string;
  cols?: number;
  rows?: number;
  can_resume?: boolean;
}

export interface AgtOverviewData {
  works: AgtWork[];
  questions: AgtQuestion[];
  runs: AgtWorkRun[];
  kpis: AgtKpiRow[];
  cli_sessions: AgtCliSession[];
  closed_window_hours: number;
}

export type AiVendor = "anthropic" | "openai" | "google" | "minimax" | "openrouter" | "infer" | "custom";
export type AiAccountKind = "oauth_cli" | "api_key" | "infer";
export type AiAuthMethod = "profile" | "key" | "infer";
export type AiEngine = "api" | "claude" | "codex" | "agy" | "gemini" | "infer" | "custom";
export type AiAccountState = "ready" | "busy" | "cooldown" | "drain" | "disabled";
export type AiQuotaSource = "provider" | "daily_limit" | "monthly_limit" | "";

export interface AiAccountUsage {
  tokens: number;
  turns: number;
  observed_at: number;
}

export interface AiAccountModelsResult {
  models: string[];
  source: string;
  fetched_at?: number;
}

export interface ClusterServerOption {
  id: string;
  name: string;
}

export interface AiAccount {
  name: string;
  vendor: AiVendor;
  kind: AiAccountKind;
  engine: AiEngine;
  holder: string;
  plan: string;
  auth_method: AiAuthMethod;
  infer_model_id?: string;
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
  has_profile_bundle?: boolean;
  profile_size_bytes?: number;
  profile_files_count?: number;
  profile_updated_at?: number;
  profile_updated_by?: string;
  worker_labels: string[];
  daily_token_limit: number;
  monthly_token_limit: number;
  monthly_budget_usd: number;
  state: AiAccountState;
  in_flight: number;
  quota_remaining: number;
  quota?: string;
  quota_source?: AiQuotaSource;
  cooldown_until?: number;
  usage?: AiAccountUsage;
  available_models?: string[];
  cli_command?: string;
  cli_args?: string[];
  cli_resume_args?: string[];
  cli_login_args?: string[];
  cli_profile_env?: string;
  cli_env?: Record<string, string>;
  last_error: string;
  version?: string;
}

export interface AiAccountInput {
  name: string;
  vendor: AiVendor;
  kind: AiAccountKind;
  engine: AiEngine;
  holder: string;
  plan: string;
  auth_method: AiAuthMethod;
  infer_model_id?: string;
  auth_username?: string;
  auth_secret?: string;
  auth_password_secret?: string;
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
  monthly_budget_usd: number;
  cli_command?: string;
  cli_args?: string[];
  cli_resume_args?: string[];
  cli_login_args?: string[];
  cli_profile_env?: string;
  cli_env?: Record<string, string>;
}

export interface AiAccountProbeResult {
  ok: boolean;
  latency_ms: number;
  message: string;
  checked_at: number;
  state?: AiAccountState;
}

export type AiCliLoginState = "running" | "done" | "failed";

export interface AiCliLoginStartResult {
  login_id: string;
  state: string;
}

export interface AiCliLoginStatus {
  login_id: string;
  state: AiCliLoginState;
  output: string;
  pty_b64?: string;
  urls: string[];
  device_code: string;
  profile_dir: string;
  error: string;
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

export type GitProtocol = "ssh" | "https" | "local";
export type GitAuthKind = "ssh_key" | "pat_token" | "none";
export type GitAccessLevel = "read" | "write_branch" | "push_main";

export interface GitAccount {
  name: string;
  display_name: string;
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
  workspace_dir?: string;
  network_timeout_sec: number;
  enabled: boolean;
  last_probe_ok: boolean | null;
  last_probe_at: number;
  last_error: string;
  version?: string;
}

export interface GitAccountInput {
  name: string;
  display_name: string;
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
  workspace_dir?: string;
  network_timeout_sec: number;
  enabled: boolean;
}

export interface SkillFileDetail {
  id: string;
  path: string;
  name: string;
  source: string;
  bytes: number;
  updated_at?: number;
  content: string;
}

export interface GitAccountTestResult {
  ok: boolean;
  latency_ms: number;
  message: string;
  repo: string;
  checked_at: number;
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
  available_infer_models?: InferModelOption[];
  version?: string;
  updated_at?: number;
}

export type AssistantConfigInput = Omit<AssistantConfig, "version" | "updated_at" | "available_infer_models">;

export type MailProvider = "microsoft" | "yandex" | "gmail" | "imap";
export type MailAuthMode = "login" | "xoauth2";

export interface MailAccount {
  id: string;
  name: string;
  provider: MailProvider;
  imap_host: string;
  login: string;
  auth_mode: MailAuthMode;
  default_folder: string;
  oauth_tenant: string;
  oauth_client_id: string;
  has_password: boolean;
  has_client_secret: boolean;
  has_refresh_token: boolean;
  enabled: boolean;
  state: string; // "available" | "disabled" | "error"
  last_error: string;
  updated_at: number;
}

export interface MailAccountInput {
  id?: string;
  name: string;
  provider: MailProvider;
  imap_host: string;
  login: string;
  auth_mode: MailAuthMode;
  default_folder: string;
  oauth_tenant: string;
  oauth_client_id: string;
  password_secret?: string;
  oauth_client_secret?: string;
  oauth_refresh_token?: string;
  clear_password?: boolean;
  clear_client_secret?: boolean;
  clear_refresh_token?: boolean;
  enabled: boolean;
}

export interface MailTestResult {
  ok: boolean;
  error?: string;
  folder?: string;
}

export type MailOAuthProvider = "microsoft" | "gmail";
export type MailOAuthFlow = "device_code" | "auth_code";

export type MailOAuthStartResult =
  | {
      flow: "device_code";
      device_code: string;
      user_code: string;
      verification_uri: string;
      message: string;
      expires_in: number;
      interval: number;
    }
  | {
      flow: "auth_code";
      state: string;
      auth_url: string;
      redirect_uri: string;
      expires_in: number;
      interval: number;
    };

export type MailOAuthPollStatus = "pending" | "authorized" | "expired" | "denied" | "error";

export interface MailOAuthPollResult {
  status: MailOAuthPollStatus;
  saved?: boolean;
  refresh_token?: string;
  error?: string;
}
