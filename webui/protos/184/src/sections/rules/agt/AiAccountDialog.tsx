import { useEffect, useId, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { fetchAiAccountModels, fetchClusterServers, isDemoMode } from "./api";
import {
  allowedEnginesFor,
  allowedKindsFor,
  catalogModelsFor,
  defaultEngineFor,
  mergeUniqueModels,
  modelDisplayLabel,
  normalizeEngineFor,
  normalizeKindFor,
  OTHER_MODEL_VALUE,
} from "./modelCatalog";
import type {
  AiAccount,
  AiAccountInput,
  AiAccountKind,
  AiAuthMethod,
  AiEngine,
  AiVendor,
  ClusterServerOption,
} from "./types";

interface Props {
  editing: AiAccount | null;
  onClose: () => void;
  onSubmit: (input: AiAccountInput, isNew: boolean, version?: string) => Promise<void>;
}

interface CliPreset {
  cli_command: string;
  cli_args: readonly string[];
  cli_resume_args: readonly string[];
  cli_profile_env: string;
  cli_stream_rules: Record<string, unknown>;
}

const NAME_RE = /^[a-z][a-z0-9-]{0,62}$/;

const CLAUDE_PRESET: CliPreset = {
  cli_command: "claude",
  cli_args: [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    "{model}",
    "--effort",
    "{effort}",
    "{prompt}",
  ],
  cli_resume_args: [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--resume",
    "{session_id}",
    "--model",
    "{model}",
    "--effort",
    "{effort}",
    "{prompt}",
  ],
  cli_profile_env: "CLAUDE_CONFIG_DIR",
  cli_stream_rules: {
    format: "jsonl",
    session_id_paths: ["session_id"],
    cwd_paths: ["cwd"],
    text_paths: ["message.content[type=text].text", "result"],
    thinking_paths: ["message.content[type=thinking].thinking"],
    tool_use_path: "message.content[type=tool_use]",
    tool_result_path: "message.content[type=tool_result]",
    usage: {
      input: "usage.input_tokens",
      output: "usage.output_tokens",
      cached: "usage.cache_read_input_tokens",
    },
  },
};

const CODEX_PRESET: CliPreset = {
  cli_command: "codex",
  cli_args: ["exec", "--json", "--model", "{model}", "-c", "model_reasoning_effort={effort}", "{prompt}"],
  cli_resume_args: ["exec", "resume", "--json", "--model", "{model}", "{session_id}", "{prompt}"],
  cli_profile_env: "CODEX_HOME",
  cli_stream_rules: {
    format: "jsonl",
    session_id_paths: ["thread_id", "session_id"],
    cwd_paths: ["cwd"],
    text_paths: ["item.text[item.type=agent_message]", "message.content[type=text].text"],
    thinking_paths: ["item.text[item.type=reasoning]"],
    usage: {
      input: "usage.input_tokens",
      output: "usage.output_tokens",
      cached: "usage.cached_input_tokens",
    },
  },
};

const AGY_PRESET: CliPreset = {
  cli_command: "agy",
  cli_args: ["-p", "--output-format", "stream-json", "--model", "{model}", "{prompt}"],
  cli_resume_args: [
    "-p",
    "--output-format",
    "stream-json",
    "--conversation",
    "{session_id}",
    "--model",
    "{model}",
    "{prompt}",
  ],
  cli_profile_env: "HOME",
  cli_stream_rules: {
    format: "jsonl",
    session_id_paths: ["conversation_id", "session_id"],
    cwd_paths: ["cwd"],
    text_paths: ["content", "delta.text", "message.content[type=text].text"],
    thinking_paths: ["thinking"],
    usage: {
      input: "usage.input_tokens",
      output: "usage.output_tokens",
      cached: "usage.cached_input_tokens",
    },
  },
};

const CUSTOM_PRESET: CliPreset = {
  cli_command: "",
  cli_args: ["{prompt}"],
  cli_resume_args: [],
  cli_profile_env: "",
  cli_stream_rules: { format: "text" },
};

function cliPresetFor(engine: AiEngine): CliPreset | null {
  if (engine === "claude") return CLAUDE_PRESET;
  if (engine === "codex") return CODEX_PRESET;
  if (engine === "agy" || engine === "gemini") return AGY_PRESET;
  if (engine === "custom") return CUSTOM_PRESET;
  return null;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function formatLines(items?: readonly string[]): string {
  return items && items.length > 0 ? items.join("\n") : "";
}

function formatEnvMap(env?: Readonly<Record<string, string>>): string {
  if (!env) return "";
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

function parseEnvMap(raw: string): { ok: true; value: Record<string, string> } | { ok: false; badLine: string } {
  const out: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) return { ok: false, badLine: line };
    const key = line.slice(0, eq).trim();
    if (!key) return { ok: false, badLine: line };
    out[key] = line.slice(eq + 1);
  }
  return { ok: true, value: out };
}

function formatStreamRules(rules?: Readonly<Record<string, unknown>>): string {
  if (!rules || Object.keys(rules).length === 0) return "";
  return JSON.stringify(rules, null, 2);
}

function parseStreamRules(
  raw: string,
):
  | { ok: true; value?: Record<string, unknown> }
  | { ok: false; kind: "syntax"; reason: string }
  | { ok: false; kind: "not_object" } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (e) {
    return { ok: false, kind: "syntax", reason: e instanceof Error ? e.message : String(e) };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, kind: "not_object" };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    const msg = typeof e.problem?.message === "string" ? e.problem.message.trim() : "";
    if (msg) return msg;
    if (e.problem?.code) return `${e.status} ${e.problem.code}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export function AiAccountDialog({ editing, onClose, onSubmit }: Props) {
  const t = useT();
  const id = useId();
  const isNew = editing === null;

  const initialVendor: AiVendor = editing?.vendor ?? "anthropic";
  const initialKind: AiAccountKind = normalizeKindFor(initialVendor, editing?.kind ?? "oauth_cli");
  const initialEngine: AiEngine = normalizeEngineFor(
    initialVendor,
    initialKind,
    editing?.engine ?? defaultEngineFor(initialVendor, initialKind),
  );
  const normalizeAuthMethodFor = (k: AiAccountKind, m?: AiAuthMethod): AiAuthMethod => {
    if (k === "api_key") return m === "password" ? "password" : "key";
    if (m === "key" || m === "password" || m === "profile") return m;
    return "profile";
  };
  const initialAuthMethod: AiAuthMethod = normalizeAuthMethodFor(initialKind, editing?.auth_method);
  const initialCliPreset = isNew ? cliPresetFor(initialEngine) : null;

  const [name, setName] = useState(editing?.name ?? "");
  const [vendor, setVendor] = useState<AiVendor>(initialVendor);
  const [kind, setKind] = useState<AiAccountKind>(initialKind);
  const [engine, setEngine] = useState<AiEngine>(initialEngine);
  const [authMethod, setAuthMethod] = useState<AiAuthMethod>(initialAuthMethod);
  const [secret, setSecret] = useState("");
  const [authUsername, setAuthUsername] = useState(editing?.auth_username ?? "");
  const [authPassword, setAuthPassword] = useState("");
  const [enabled, setEnabled] = useState(editing?.enabled ?? true);
  const [maxConcurrent, setMaxConcurrent] = useState(String(editing?.max_concurrent ?? 1));
  const [priority, setPriority] = useState(String(editing?.priority ?? 100));
  const [cooldownSec, setCooldownSec] = useState(String(editing?.cooldown_sec ?? 300));
  const [defaultModel, setDefaultModel] = useState(editing?.default_model ?? "");
  const [customDefaultMode, setCustomDefaultMode] = useState(false);
  const [allowedModels, setAllowedModels] = useState<string[]>(editing?.allowed_models ?? []);
  const [customAllowedInput, setCustomAllowedInput] = useState("");
  const [liveModels, setLiveModels] = useState<string[]>(editing?.available_models ?? []);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [baseUrl, setBaseUrl] = useState(editing?.base_url ?? "");
  const [proxyUrl, setProxyUrl] = useState(editing?.proxy_url ?? "");
  const [server, setServer] = useState(editing?.server ?? "");
  const [clusterServers, setClusterServers] = useState<ClusterServerOption[]>([]);
  const [profileDir, setProfileDir] = useState(editing?.profile_dir ?? "");
  const [dailyTokens, setDailyTokens] = useState(String(editing?.daily_token_limit ?? 0));
  const [monthlyTokens, setMonthlyTokens] = useState(String(editing?.monthly_token_limit ?? 0));
  const [cliCommand, setCliCommand] = useState(editing?.cli_command ?? initialCliPreset?.cli_command ?? "");
  const [cliArgsText, setCliArgsText] = useState(formatLines(editing?.cli_args ?? initialCliPreset?.cli_args));
  const [cliResumeArgsText, setCliResumeArgsText] = useState(
    formatLines(editing?.cli_resume_args ?? initialCliPreset?.cli_resume_args),
  );
  const [cliProfileEnv, setCliProfileEnv] = useState(
    editing?.cli_profile_env ?? initialCliPreset?.cli_profile_env ?? "",
  );
  const [cliEnvText, setCliEnvText] = useState(formatEnvMap(editing?.cli_env));
  const [cliStreamRulesText, setCliStreamRulesText] = useState(
    formatStreamRules(editing?.cli_stream_rules ?? initialCliPreset?.cli_stream_rules),
  );
  const [cliDetailsOpen, setCliDetailsOpen] = useState(initialEngine === "custom");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const editName = editing?.name ?? "";
  const isApiKey = kind === "api_key";
  const isOauthCli = kind === "oauth_cli";
  const allowedKinds = allowedKindsFor(vendor);
  const allowedEngines = allowedEnginesFor(vendor, kind);
  const allowedAuthMethods: readonly AiAuthMethod[] = isApiKey ? ["key", "password"] : ["profile", "key", "password"];
  const showEngineField = !(allowedEngines.length === 1 && allowedEngines[0] === "api");
  const isDirectApi = isApiKey && engine === "api";
  const matchesEditingCombo = editing !== null && editing.vendor === vendor && editing.engine === engine;
  const hasExistingCliConfig = Boolean(
    editing?.cli_command ||
    editing?.cli_args?.length ||
    editing?.cli_resume_args?.length ||
    editing?.cli_profile_env ||
    (editing?.cli_env && Object.keys(editing.cli_env).length > 0) ||
    (editing?.cli_stream_rules && Object.keys(editing.cli_stream_rules).length > 0),
  );
  const showCliConfig = isOauthCli || engine !== "api" || cliCommand.trim() !== "" || hasExistingCliConfig;

  const envParsed = parseEnvMap(cliEnvText);
  const cliEnvError = !envParsed.ok ? t("agt.ai.errCliEnvLine", { line: envParsed.badLine }) : "";
  const streamRulesParsed = parseStreamRules(cliStreamRulesText);
  const streamRulesError = !streamRulesParsed.ok
    ? streamRulesParsed.kind === "syntax"
      ? t("agt.ai.errCliStreamRulesJson", { reason: streamRulesParsed.reason })
      : t("agt.ai.errCliStreamRulesObject", { example: '{"format":"jsonl"}' })
    : "";

  useEffect(() => {
    let cancelled = false;
    void fetchClusterServers(isDemoMode()).then((list) => {
      if (!cancelled) setClusterServers(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isNew || !editName || !matchesEditingCombo) return;
    let cancelled = false;
    void fetchAiAccountModels(editName, vendor, engine).then((res) => {
      if (!cancelled) setLiveModels(res.models);
    });
    return () => {
      cancelled = true;
    };
  }, [isNew, editName, matchesEditingCombo, vendor, engine]);

  const handleRefreshModels = async () => {
    if (isNew || !editName || !matchesEditingCombo) return;
    setModelsLoading(true);
    try {
      const res = await fetchAiAccountModels(editName, vendor, engine);
      setLiveModels(res.models);
    } finally {
      setModelsLoading(false);
    }
  };

  const syncLiveModels = (nextVendor: AiVendor, nextEngine: AiEngine) => {
    if (!editing || editing.vendor !== nextVendor || editing.engine !== nextEngine) {
      setLiveModels([]);
    } else {
      setLiveModels(editing.available_models ?? []);
    }
  };

  const applyCliPreset = (targetEngine: AiEngine) => {
    const preset = cliPresetFor(targetEngine);
    if (preset) {
      setCliCommand(preset.cli_command);
      setCliArgsText(formatLines(preset.cli_args));
      setCliResumeArgsText(formatLines(preset.cli_resume_args));
      setCliProfileEnv(preset.cli_profile_env);
      setCliStreamRulesText(formatStreamRules(preset.cli_stream_rules));
    } else {
      setCliCommand("");
      setCliArgsText("");
      setCliResumeArgsText("");
      setCliProfileEnv("");
      setCliStreamRulesText("");
    }
  };

  const isCliFieldsUntouchedOrPreset = (prevEngine: AiEngine): boolean => {
    const allEmpty =
      cliCommand.trim() === "" &&
      cliArgsText.trim() === "" &&
      cliResumeArgsText.trim() === "" &&
      cliProfileEnv.trim() === "" &&
      cliStreamRulesText.trim() === "";
    if (allEmpty) return true;
    const preset = cliPresetFor(prevEngine);
    if (!preset) return false;
    if (cliCommand.trim() !== preset.cli_command) return false;
    if (JSON.stringify(splitLines(cliArgsText)) !== JSON.stringify(preset.cli_args)) return false;
    if (JSON.stringify(splitLines(cliResumeArgsText)) !== JSON.stringify(preset.cli_resume_args)) return false;
    if (cliProfileEnv.trim() !== preset.cli_profile_env) return false;
    if (!streamRulesParsed.ok) return false;
    return JSON.stringify(streamRulesParsed.value ?? {}) === JSON.stringify(preset.cli_stream_rules);
  };

  const syncCliPreset = (prevEngine: AiEngine, nextEngine: AiEngine) => {
    if (nextEngine === "custom") {
      setCliDetailsOpen(true);
    }
    if (prevEngine === nextEngine) return;
    if (isCliFieldsUntouchedOrPreset(prevEngine)) {
      applyCliPreset(nextEngine);
    }
  };

  const handleVendorChange = (nextVendor: AiVendor) => {
    const nextKind = normalizeKindFor(nextVendor, kind);
    const nextEngine = defaultEngineFor(nextVendor, nextKind);
    setVendor(nextVendor);
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod((prev) => normalizeAuthMethodFor(nextKind, prev));
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncCliPreset(engine, nextEngine);
    syncLiveModels(nextVendor, nextEngine);
  };

  const handleKindChange = (nextKindRaw: AiAccountKind) => {
    const nextKind = normalizeKindFor(vendor, nextKindRaw);
    const nextEngine = defaultEngineFor(vendor, nextKind);
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod(nextKind === "api_key" ? (authMethod === "password" ? "password" : "key") : "profile");
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncCliPreset(engine, nextEngine);
    syncLiveModels(vendor, nextEngine);
  };

  const handleEngineChange = (nextEngineRaw: AiEngine) => {
    const nextEngine = normalizeEngineFor(vendor, kind, nextEngineRaw);
    setEngine(nextEngine);
    syncCliPreset(engine, nextEngine);
    syncLiveModels(vendor, nextEngine);
  };

  const engineLabel = (eng: AiEngine): string => {
    if (eng === "api") return t("agt.ai.engine.api");
    if (eng === "custom") return t("agt.ai.engine.custom");
    return eng;
  };

  const catalogModels = catalogModelsFor(vendor, engine);
  const availableModels = mergeUniqueModels(liveModels, catalogModels);
  const defaultSelectModels = mergeUniqueModels(
    availableModels,
    allowedModels,
    defaultModel && !customDefaultMode ? [defaultModel] : [],
  );
  const chipModels = mergeUniqueModels(availableModels, allowedModels);
  const cleanServer = server.trim();
  const serverOptions =
    cleanServer && !clusterServers.some((s) => s.id === cleanServer)
      ? [...clusterServers, { id: cleanServer, name: cleanServer }]
      : clusterServers;

  const toggleAllowedModel = (modelId: string) => {
    setAllowedModels((prev) => (prev.includes(modelId) ? prev.filter((m) => m !== modelId) : [...prev, modelId]));
  };

  const addCustomAllowedModels = () => {
    const additions = splitList(customAllowedInput);
    if (additions.length === 0) return;
    setAllowedModels((prev) => mergeUniqueModels(prev, additions));
    setCustomAllowedInput("");
  };

  const submit = async () => {
    const cleanName = name.trim();
    if (!NAME_RE.test(cleanName)) {
      setError(t("agt.ai.errName"));
      return;
    }
    if (showCliConfig && !envParsed.ok) {
      setCliDetailsOpen(true);
      setError(cliEnvError);
      return;
    }
    if (showCliConfig && !streamRulesParsed.ok) {
      setCliDetailsOpen(true);
      setError(streamRulesError);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const normalizedKind = normalizeKindFor(vendor, kind);
      const normalizedEngine = normalizeEngineFor(vendor, normalizedKind, engine);
      const normalizedAuthMethod = normalizeAuthMethodFor(normalizedKind, authMethod);
      const directApi = normalizedKind === "api_key" && normalizedEngine === "api";
      const includeCliValues = showCliConfig && (!directApi || cliCommand.trim() !== "");
      const payload: AiAccountInput = {
        name: cleanName,
        vendor,
        kind: normalizedKind,
        engine: normalizedEngine,
        holder: editing?.holder ?? "",
        plan: editing?.plan ?? "",
        auth_method: normalizedAuthMethod,
        ...(normalizedAuthMethod === "key" && secret.trim() ? { auth_secret: secret.trim() } : {}),
        ...(normalizedAuthMethod === "password"
          ? {
              auth_username: authUsername.trim(),
              ...(authPassword.trim() ? { auth_password_secret: authPassword.trim() } : {}),
            }
          : {}),
        enabled,
        drain: editing?.drain ?? false,
        max_concurrent: normalizedKind === "oauth_cli" ? 1 : Math.max(1, Math.min(16, Number(maxConcurrent) || 1)),
        priority: Math.max(0, Math.min(1000, Number(priority) || 100)),
        cooldown_sec: Math.max(30, Math.min(86400, Number(cooldownSec) || 300)),
        default_model: defaultModel.trim(),
        allowed_models: mergeUniqueModels(allowedModels, splitList(customAllowedInput)),
        base_url: baseUrl.trim(),
        proxy_url: proxyUrl.trim(),
        server: server.trim(),
        profile_dir: normalizedKind === "oauth_cli" ? profileDir.trim() : directApi ? "" : (editing?.profile_dir ?? ""),
        worker_labels: editing?.worker_labels ?? (normalizedKind === "oauth_cli" ? ["cli"] : []),
        daily_token_limit: Math.max(0, Number(dailyTokens) || 0),
        monthly_token_limit: Math.max(0, Number(monthlyTokens) || 0),
        monthly_budget_usd: 0,
        cli_command: includeCliValues ? cliCommand.trim() : "",
        cli_args: includeCliValues ? splitLines(cliArgsText) : [],
        cli_resume_args: includeCliValues ? splitLines(cliResumeArgsText) : [],
        cli_profile_env: includeCliValues ? cliProfileEnv.trim() : "",
        cli_env: includeCliValues && envParsed.ok ? envParsed.value : {},
        cli_stream_rules:
          includeCliValues && streamRulesParsed.ok && streamRulesParsed.value ? streamRulesParsed.value : {},
      };
      await onSubmit(payload, isNew, editing?.version);
      onClose();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      wide
      firm
      title={isNew ? t("agt.ai.dialogNew") : t("agt.ai.dialogEdit", { name: editing.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("agt.common.cancel")}</Button>
          <Button primary busy={busy} onClick={() => void submit()}>
            {t("agt.common.save")}
          </Button>
        </>
      }
    >
      <div className="agt-stack">
        {error && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}
        <div className="agt-form-grid">
          <div className="agt-field">
            <label htmlFor={`${id}-name`}>{t("agt.ai.fieldName")}</label>
            <input
              id={`${id}-name`}
              type="text"
              disabled={!isNew}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {isNew && <span className="agt-meta">{t("agt.ai.fieldNameHint")}</span>}
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-vendor`}>{t("agt.ai.fieldVendor")}</label>
            <select id={`${id}-vendor`} value={vendor} onChange={(e) => handleVendorChange(e.target.value as AiVendor)}>
              <option value="anthropic">{t("agt.ai.vendor.anthropic")}</option>
              <option value="openai">{t("agt.ai.vendor.openai")}</option>
              <option value="google">{t("agt.ai.vendor.google")}</option>
              <option value="minimax">{t("agt.ai.vendor.minimax")}</option>
              <option value="openrouter">{t("agt.ai.vendor.openrouter")}</option>
              <option value="custom">{t("agt.ai.vendor.custom")}</option>
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-kind`}>{t("agt.ai.fieldKind")}</label>
            <select
              id={`${id}-kind`}
              disabled={allowedKinds.length <= 1}
              value={kind}
              onChange={(e) => handleKindChange(e.target.value as AiAccountKind)}
            >
              {allowedKinds.map((k) => (
                <option key={k} value={k}>
                  {t(`agt.ai.kind.${k}`)}
                </option>
              ))}
            </select>
            {!showEngineField && <span className="agt-meta">{t("agt.ai.engine.api")}</span>}
          </div>

          {showEngineField && (
            <div className="agt-field">
              <label htmlFor={`${id}-engine`}>{t("agt.ai.fieldEngine")}</label>
              <select
                id={`${id}-engine`}
                value={engine}
                onChange={(e) => handleEngineChange(e.target.value as AiEngine)}
              >
                {allowedEngines.map((eng) => (
                  <option key={eng} value={eng}>
                    {engineLabel(eng)}
                  </option>
                ))}
              </select>
              {isDirectApi && <span className="agt-meta">{t("agt.ai.engineApiHint")}</span>}
            </div>
          )}

          <div className="agt-field">
            <label htmlFor={`${id}-authm`}>{t("agt.ai.fieldAuthMethod")}</label>
            <select
              id={`${id}-authm`}
              value={authMethod}
              onChange={(e) => setAuthMethod(e.target.value as AiAuthMethod)}
            >
              {allowedAuthMethods.map((m) => (
                <option key={m} value={m}>
                  {t(`agt.ai.authMethod.${m}`)}
                </option>
              ))}
            </select>
          </div>

          {authMethod === "key" && (
            <div className={`agt-field${isApiKey && vendor === "custom" ? "" : " wide"}`}>
              <label htmlFor={`${id}-secret`}>{t("agt.ai.fieldSecretToken")}</label>
              <input
                id={`${id}-secret`}
                type="password"
                autoComplete="new-password"
                value={secret}
                placeholder={editing?.has_secret ? "••••••••" : ""}
                onChange={(e) => setSecret(e.target.value)}
              />
              <span className="agt-meta">
                {editing?.has_secret ? t("agt.ai.fieldSecretTokenSet") : t("agt.ai.fieldSecretTokenNew")}
              </span>
            </div>
          )}

          {authMethod === "password" && (
            <>
              <div className="agt-field">
                <label htmlFor={`${id}-auser`}>{t("agt.ai.fieldAuthUsername")}</label>
                <input
                  id={`${id}-auser`}
                  type="text"
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                />
              </div>
              <div className="agt-field">
                <label htmlFor={`${id}-apass`}>{t("agt.ai.fieldAuthPassword")}</label>
                <input
                  id={`${id}-apass`}
                  type="password"
                  autoComplete="new-password"
                  value={authPassword}
                  placeholder={editing?.has_password ? "••••••••" : ""}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
                <span className="agt-meta">
                  {editing?.has_password ? t("agt.ai.fieldAuthPasswordSet") : t("agt.ai.fieldAuthPasswordNew")}
                </span>
              </div>
            </>
          )}

          {isApiKey && vendor === "custom" && (
            <div className="agt-field">
              <label htmlFor={`${id}-base`}>{t("agt.ai.fieldBaseUrl")}</label>
              <input id={`${id}-base`} type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
            </div>
          )}

          {isOauthCli && (
            <>
              <div className="agt-field">
                <label htmlFor={`${id}-server`}>{t("agt.ai.fieldServer")}</label>
                <select id={`${id}-server`} value={server} onChange={(e) => setServer(e.target.value)}>
                  <option value="">{t("agt.ai.serverAny")}</option>
                  {serverOptions.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.name}
                    </option>
                  ))}
                </select>
                <span className="agt-meta">{t("agt.ai.fieldServerOauthHint")}</span>
              </div>

              <div className="agt-field">
                <label htmlFor={`${id}-prof`}>{t("agt.ai.fieldProfileDir")}</label>
                <input
                  id={`${id}-prof`}
                  type="text"
                  value={profileDir}
                  onChange={(e) => setProfileDir(e.target.value)}
                />
                {authMethod !== "profile" && (
                  <span className="agt-meta">{t("agt.ai.fieldProfileDirOptionalHint")}</span>
                )}
              </div>
            </>
          )}

          <div className="agt-field wide">
            <div className="agt-field-head">
              <label htmlFor={`${id}-defm`}>{t("agt.ai.fieldDefaultModel")}</label>
              {!isNew && matchesEditingCombo && (
                <Button small busy={modelsLoading} onClick={() => void handleRefreshModels()}>
                  {modelsLoading ? t("agt.ai.modelsLoading") : t("agt.ai.refreshModels")}
                </Button>
              )}
            </div>
            <select
              id={`${id}-defm`}
              value={customDefaultMode ? OTHER_MODEL_VALUE : defaultModel}
              onChange={(e) => {
                const val = e.target.value;
                if (val === OTHER_MODEL_VALUE) {
                  setCustomDefaultMode(true);
                } else {
                  setCustomDefaultMode(false);
                  setDefaultModel(val);
                }
              }}
            >
              <option value="">{t("agt.common.none")}</option>
              {defaultSelectModels.map((m) => (
                <option key={m} value={m}>
                  {modelDisplayLabel(m)}
                </option>
              ))}
              <option value={OTHER_MODEL_VALUE}>{t("agt.ai.modelOther")}</option>
            </select>
            {customDefaultMode && (
              <input
                className="agt-custom-input"
                type="text"
                placeholder={t("agt.ai.modelCustomPlaceholder")}
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
              />
            )}
          </div>

          <div className="agt-field wide">
            <label className="agt-check">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>{t("agt.ai.fieldEnabled")}</span>
            </label>
          </div>
        </div>

        {showCliConfig && (
          <details
            className="agt-details"
            open={cliDetailsOpen}
            onToggle={(e) => setCliDetailsOpen(e.currentTarget.open)}
          >
            <summary>{t("agt.ai.cliSectionTitle")}</summary>
            <div className="agt-form-grid agt-details-body">
              <div className="agt-field wide">
                <div className="agt-field-head">
                  <span className="agt-meta">{t("agt.ai.cliSectionHint")}</span>
                  {cliPresetFor(engine) && (
                    <Button small onClick={() => applyCliPreset(engine)}>
                      {t("agt.ai.cliResetPreset")}
                    </Button>
                  )}
                </div>
              </div>

              <div className="agt-field">
                <label htmlFor={`${id}-clicmd`}>{t("agt.ai.fieldCliCommand")}</label>
                <input
                  id={`${id}-clicmd`}
                  type="text"
                  className="agt-mono"
                  placeholder={t("agt.ai.fieldCliCommandPlaceholder")}
                  value={cliCommand}
                  onChange={(e) => setCliCommand(e.target.value)}
                />
                <span className="agt-meta">{t("agt.ai.fieldCliCommandHint")}</span>
              </div>

              <div className="agt-field">
                <label htmlFor={`${id}-cliprofenv`}>{t("agt.ai.fieldCliProfileEnv")}</label>
                <input
                  id={`${id}-cliprofenv`}
                  type="text"
                  className="agt-mono"
                  placeholder="CLAUDE_CONFIG_DIR"
                  value={cliProfileEnv}
                  onChange={(e) => setCliProfileEnv(e.target.value)}
                />
                <span className="agt-meta">{t("agt.ai.fieldCliProfileEnvHint")}</span>
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-cliargs`}>{t("agt.ai.fieldCliArgs")}</label>
                <textarea
                  id={`${id}-cliargs`}
                  rows={4}
                  value={cliArgsText}
                  onChange={(e) => setCliArgsText(e.target.value)}
                />
                <span className="agt-meta">
                  {t("agt.ai.fieldCliArgsHint", { vars: "{prompt}, {model}, {effort}, {cwd}" })}
                </span>
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-cliresume`}>{t("agt.ai.fieldCliResumeArgs")}</label>
                <textarea
                  id={`${id}-cliresume`}
                  rows={4}
                  value={cliResumeArgsText}
                  onChange={(e) => setCliResumeArgsText(e.target.value)}
                />
                <span className="agt-meta">
                  {t("agt.ai.fieldCliResumeArgsHint", {
                    vars: "{session_id}, {prompt}, {model}, {effort}, {cwd}",
                  })}
                </span>
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-clienv`}>{t("agt.ai.fieldCliEnv")}</label>
                <textarea
                  id={`${id}-clienv`}
                  rows={3}
                  className={cliEnvError ? "agt-bad" : undefined}
                  placeholder="NO_COLOR=1"
                  value={cliEnvText}
                  onChange={(e) => setCliEnvText(e.target.value)}
                />
                {cliEnvError ? (
                  <span className="agt-field-err" role="alert">
                    {cliEnvError}
                  </span>
                ) : (
                  <span className="agt-meta">{t("agt.ai.fieldCliEnvHint")}</span>
                )}
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-clirules`}>{t("agt.ai.fieldCliStreamRules")}</label>
                <textarea
                  id={`${id}-clirules`}
                  rows={7}
                  className={`agt-cli-rules-area${streamRulesError ? " agt-bad" : ""}`}
                  value={cliStreamRulesText}
                  onChange={(e) => setCliStreamRulesText(e.target.value)}
                />
                {streamRulesError ? (
                  <span className="agt-field-err" role="alert">
                    {streamRulesError}
                  </span>
                ) : (
                  <span className="agt-meta">{t("agt.ai.fieldCliStreamRulesHint")}</span>
                )}
              </div>
            </div>
          </details>
        )}

        <details className="agt-details">
          <summary>{t("agt.ai.advanced")}</summary>
          <div className="agt-form-grid agt-details-body">
            <div className="agt-field wide">
              <label htmlFor={`${id}-allowm`}>{t("agt.ai.fieldAllowedModels")}</label>
              {chipModels.length > 0 && (
                <div className="agt-model-chips">
                  {chipModels.map((m) => {
                    const selected = allowedModels.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`agt-chip${selected ? " active" : ""}`}
                        aria-pressed={selected}
                        title={m}
                        onClick={() => toggleAllowedModel(m)}
                      >
                        {modelDisplayLabel(m)}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="agt-model-add">
                <input
                  id={`${id}-allowm`}
                  type="text"
                  placeholder={t("agt.ai.addModelPlaceholder")}
                  value={customAllowedInput}
                  onChange={(e) => setCustomAllowedInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomAllowedModels();
                    }
                  }}
                />
                <Button small onClick={addCustomAllowedModels}>
                  {t("agt.ai.addModelBtn")}
                </Button>
              </div>
            </div>

            <div className="agt-field">
              <label htmlFor={`${id}-dtok`}>{t("agt.ai.fieldDailyTokens")}</label>
              <input
                id={`${id}-dtok`}
                type="number"
                min={0}
                value={dailyTokens}
                onChange={(e) => setDailyTokens(e.target.value)}
              />
            </div>

            <div className="agt-field">
              <label htmlFor={`${id}-mtok`}>{t("agt.ai.fieldMonthlyTokens")}</label>
              <input
                id={`${id}-mtok`}
                type="number"
                min={0}
                value={monthlyTokens}
                onChange={(e) => setMonthlyTokens(e.target.value)}
              />
            </div>

            <div className="agt-field">
              <label htmlFor={`${id}-prio`}>{t("agt.ai.fieldPriority")}</label>
              <input
                id={`${id}-prio`}
                type="number"
                min={0}
                max={1000}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              />
            </div>

            <div className="agt-field">
              <label htmlFor={`${id}-cool`}>{t("agt.ai.fieldCooldown")}</label>
              <input
                id={`${id}-cool`}
                type="number"
                min={30}
                max={86400}
                value={cooldownSec}
                onChange={(e) => setCooldownSec(e.target.value)}
              />
            </div>

            {isApiKey && (
              <>
                <div className="agt-field">
                  <label htmlFor={`${id}-conc`}>{t("agt.ai.fieldMaxConcurrent")}</label>
                  <input
                    id={`${id}-conc`}
                    type="number"
                    min={1}
                    max={16}
                    value={maxConcurrent}
                    onChange={(e) => setMaxConcurrent(e.target.value)}
                  />
                </div>

                <div className="agt-field">
                  <label htmlFor={`${id}-server`}>{t("agt.ai.fieldServer")}</label>
                  <select id={`${id}-server`} value={server} onChange={(e) => setServer(e.target.value)}>
                    <option value="">{t("agt.ai.serverAny")}</option>
                    {serverOptions.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {!(isApiKey && vendor === "custom") && (
              <div className="agt-field">
                <label htmlFor={`${id}-base`}>{t("agt.ai.fieldBaseUrl")}</label>
                <input id={`${id}-base`} type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
              </div>
            )}

            <div className="agt-field">
              <label htmlFor={`${id}-proxy`}>{t("agt.ai.fieldProxyUrl")}</label>
              <input id={`${id}-proxy`} type="text" value={proxyUrl} onChange={(e) => setProxyUrl(e.target.value)} />
            </div>
          </div>
        </details>
      </div>
    </Dialog>
  );
}
