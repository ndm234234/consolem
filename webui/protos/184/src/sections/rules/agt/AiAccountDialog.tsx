import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import {
  decodeUtf8Base64,
  fetchAiAccountModels,
  fetchAiAccounts,
  fetchClusterServers,
  isDemoMode,
  pollAiCliLogin,
  sendAiCliLoginInput,
  startAiCliLogin,
} from "./api";
import { CliTerminal, type CliTerminalHandle } from "./CliTerminal";
import { buildApiWsUrl, parsePtyWsMessage } from "./ptyWs";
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
  AiCliLoginStatus,
  AiEngine,
  AiVendor,
  ClusterServerOption,
  InferModelOption,
} from "./types";

interface Props {
  editing: AiAccount | null;
  availableInferModels?: readonly InferModelOption[];
  onClose: () => void;
  onSubmit: (input: AiAccountInput, isNew: boolean, version?: string) => Promise<AiAccount>;
  onCliLoginDone?: () => void;
}

interface CliPreset {
  cli_command: string;
  cli_args: readonly string[];
  cli_resume_args: readonly string[];
  cli_login_args: readonly string[];
  cli_env: Readonly<Record<string, string>>;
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
  cli_login_args: ["auth", "login"],
  cli_env: { CLAUDE_CONFIG_DIR: "{profile_dir}" },
};

const CODEX_PRESET: CliPreset = {
  cli_command: "codex",
  cli_args: ["exec", "--json", "--model", "{model}", "-c", "model_reasoning_effort={effort}", "{prompt}"],
  cli_resume_args: ["exec", "resume", "--json", "--model", "{model}", "{session_id}", "{prompt}"],
  cli_login_args: ["login", "--device-auth"],
  cli_env: { CODEX_HOME: "{profile_dir}" },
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
  cli_login_args: ["login"],
  cli_env: { HOME: "{profile_dir}" },
};

const CUSTOM_PRESET: CliPreset = {
  cli_command: "",
  cli_args: ["{prompt}"],
  cli_resume_args: [],
  cli_login_args: [],
  cli_env: {},
};

function cliPresetFor(engine: AiEngine): CliPreset | null {
  if (engine === "claude") return CLAUDE_PRESET;
  if (engine === "codex") return CODEX_PRESET;
  if (engine === "agy" || engine === "gemini") return AGY_PRESET;
  if (engine === "custom") return CUSTOM_PRESET;
  return null;
}

function normalizeAuthMethodFor(k: AiAccountKind, m?: string): AiAuthMethod {
  if (k === "infer") return "infer";
  if (k === "api_key") return "key";
  if (m === "key") return "key";
  return "profile";
}

function formatInferOptionLabel(m: InferModelOption): string {
  const tag = m.chat_enabled ? "chat" : m.mode;
  return m.model ? `${m.name} (${tag} · ${m.model})` : `${m.name} (${tag})`;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseWorkerLabels(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const label = part.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      out.push(label);
    }
  }
  return out;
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

function buildInitialCliEnv(editing: AiAccount | null, preset: CliPreset | null): Record<string, string> {
  if (!editing) {
    return preset ? { ...preset.cli_env } : {};
  }
  const merged: Record<string, string> = { ...(editing.cli_env ?? {}) };
  const legacyKey = editing.cli_profile_env?.trim();
  if (legacyKey && !(legacyKey in merged)) {
    merged[legacyKey] = "{profile_dir}";
  }
  return merged;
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

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    const msg = typeof e.problem?.message === "string" ? e.problem.message.trim() : "";
    if (msg) return msg;
    if (e.problem?.code) return `${e.status} ${e.problem.code}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export function AiAccountDialog({ editing, availableInferModels = [], onClose, onSubmit, onCliLoginDone }: Props) {
  const t = useT();
  const id = useId();
  const [savedAccount, setSavedAccount] = useState<AiAccount | null>(editing);
  const isNew = savedAccount === null;

  const initialIsInfer = editing?.kind === "infer" || editing?.vendor === "infer" || editing?.auth_method === "infer";
  const initialVendor: AiVendor = initialIsInfer ? "infer" : (editing?.vendor ?? "anthropic");
  const initialKind: AiAccountKind = initialIsInfer
    ? "infer"
    : normalizeKindFor(initialVendor, editing?.kind ?? "oauth_cli");
  const initialEngine: AiEngine = initialIsInfer
    ? "infer"
    : normalizeEngineFor(initialVendor, initialKind, editing?.engine ?? defaultEngineFor(initialVendor, initialKind));
  const initialAuthMethod: AiAuthMethod = normalizeAuthMethodFor(initialKind, editing?.auth_method);
  const initialCliPreset = editing === null && !initialIsInfer ? cliPresetFor(initialEngine) : null;
  const fallbackLoginPreset =
    !initialIsInfer && editing?.cli_login_args === undefined ? cliPresetFor(initialEngine) : null;

  const [name, setName] = useState(editing?.name ?? "");
  const [vendor, setVendor] = useState<AiVendor>(initialVendor);
  const [lastCloudVendor, setLastCloudVendor] = useState<AiVendor>(
    initialVendor !== "infer" ? initialVendor : "anthropic",
  );
  const [kind, setKind] = useState<AiAccountKind>(initialKind);
  const [engine, setEngine] = useState<AiEngine>(initialEngine);
  const [authMethod, setAuthMethod] = useState<AiAuthMethod>(initialAuthMethod);
  const [inferModelId, setInferModelId] = useState(editing?.infer_model_id ?? "");
  const [customInferModelMode, setCustomInferModelMode] = useState(false);
  const [secret, setSecret] = useState("");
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
  const [workerLabelsText, setWorkerLabelsText] = useState(
    editing ? editing.worker_labels.join(", ") : initialKind === "oauth_cli" ? "cli" : "",
  );
  const [dailyTokens, setDailyTokens] = useState(String(editing?.daily_token_limit ?? 0));
  const [monthlyTokens, setMonthlyTokens] = useState(String(editing?.monthly_token_limit ?? 0));
  const [cliCommand, setCliCommand] = useState(editing?.cli_command ?? initialCliPreset?.cli_command ?? "");
  const [cliArgsText, setCliArgsText] = useState(formatLines(editing?.cli_args ?? initialCliPreset?.cli_args));
  const [cliResumeArgsText, setCliResumeArgsText] = useState(
    formatLines(editing?.cli_resume_args ?? initialCliPreset?.cli_resume_args),
  );
  const [cliLoginArgsText, setCliLoginArgsText] = useState(
    formatLines(editing?.cli_login_args ?? initialCliPreset?.cli_login_args ?? fallbackLoginPreset?.cli_login_args),
  );
  const [cliEnvText, setCliEnvText] = useState(formatEnvMap(buildInitialCliEnv(editing, initialCliPreset)));
  const [cliDetailsOpen, setCliDetailsOpen] = useState(initialEngine === "custom");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [cliLoginSession, setCliLoginSession] = useState<{ accountId: string; loginId: string } | null>(null);
  const [cliLoginStatus, setCliLoginStatus] = useState<AiCliLoginStatus | null>(null);
  const [cliLoginStarting, setCliLoginStarting] = useState(false);
  const [cliLoginStartError, setCliLoginStartError] = useState("");
  const [cliLoginCancelling, setCliLoginCancelling] = useState(false);
  const [copiedDeviceCode, setCopiedDeviceCode] = useState(false);
  const [cliLoginUsingWs, setCliLoginUsingWs] = useState(false);
  const loginTermRef = useRef<CliTerminalHandle | null>(null);
  const loginWsRef = useRef<WebSocket | null>(null);
  const loginDimsRef = useRef<{ cols: number; rows: number }>({ cols: 100, rows: 20 });
  const onCliLoginDoneRef = useRef(onCliLoginDone);
  useEffect(() => {
    onCliLoginDoneRef.current = onCliLoginDone;
  }, [onCliLoginDone]);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshAccountAfterCliLogin = (accountId: string) => {
    onCliLoginDoneRef.current?.();
    void fetchAiAccounts()
      .then((list) => {
        if (!mountedRef.current) return;
        const fresh = list.find((a) => a.name === accountId);
        if (fresh) setSavedAccount(fresh);
      })
      .catch(() => {
        // Ignore background refresh errors
      });
  };

  const editName = savedAccount?.name ?? "";
  const isInfer = kind === "infer";
  const isApiKey = kind === "api_key";
  const isOauthCli = kind === "oauth_cli";
  const allKinds: readonly AiAccountKind[] = ["oauth_cli", "api_key", "infer"];
  const allowedEngines = allowedEnginesFor(vendor, kind);
  const allowedAuthMethods: readonly AiAuthMethod[] = isInfer ? ["infer"] : isApiKey ? ["key"] : ["profile", "key"];
  const showEngineField = !isInfer && !(allowedEngines.length === 1 && allowedEngines[0] === "api");
  const isDirectApi = isApiKey && engine === "api";
  const matchesEditingCombo =
    !isInfer && savedAccount !== null && savedAccount.vendor === vendor && savedAccount.engine === engine;
  const hasExistingCliConfig = Boolean(
    savedAccount?.cli_command ||
    savedAccount?.cli_args?.length ||
    savedAccount?.cli_resume_args?.length ||
    savedAccount?.cli_login_args?.length ||
    savedAccount?.cli_profile_env ||
    (savedAccount?.cli_env && Object.keys(savedAccount.cli_env).length > 0),
  );
  const showCliConfig =
    !isInfer && (isOauthCli || engine !== "api" || cliCommand.trim() !== "" || hasExistingCliConfig);
  const matchedInferModel = availableInferModels.find((m) => m.id === inferModelId.trim());

  const envParsed = parseEnvMap(cliEnvText);
  const cliEnvError = !envParsed.ok ? t("agt.ai.errCliEnvLine", { line: envParsed.badLine }) : "";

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

  useEffect(() => {
    if (!cliLoginSession) return;
    let cancelled = false;
    let finished = false;
    let offset = 0;
    let reconnectAttempts = 0;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const { accountId, loginId } = cliLoginSession;

    const startHttpPoll = () => {
      if (cancelled || finished) return;
      setCliLoginUsingWs(false);
      const tick = async () => {
        try {
          const res = await pollAiCliLogin(accountId, loginId);
          if (cancelled) return;
          setCliLoginStatus(res);
          if (res.state === "running") {
            timer = globalThis.setTimeout(() => {
              void tick();
            }, 500);
            return;
          }
          finished = true;
          setCliLoginSession(null);
          if (res.state === "done") {
            refreshAccountAfterCliLogin(accountId);
          }
        } catch (e) {
          if (cancelled) return;
          finished = true;
          setCliLoginSession(null);
          setCliLoginStatus((prev) => ({
            login_id: loginId,
            state: "failed",
            output: prev?.output ?? "",
            urls: prev?.urls ?? [],
            device_code: prev?.device_code ?? "",
            profile_dir: prev?.profile_dir ?? "",
            error: formatError(e),
          }));
        }
      };
      void tick();
    };

    const connectWs = () => {
      if (cancelled || finished) return;
      const wsUrl = buildApiWsUrl(
        `/assist/accounts/${encodeURIComponent(accountId)}/cli-login/${encodeURIComponent(loginId)}/ws`,
        { offset },
      );
      if (!wsUrl) {
        startHttpPoll();
        return;
      }
      let opened = false;
      let ws: WebSocket;
      try {
        ws = new globalThis.WebSocket(wsUrl);
      } catch {
        startHttpPoll();
        return;
      }
      loginWsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        opened = true;
        reconnectAttempts = 0;
        setCliLoginUsingWs(true);
        const { cols, rows } = loginDimsRef.current;
        try {
          ws.send(JSON.stringify({ type: "resize", cols, rows }));
        } catch {
          // Ignore send errors on closing socket
        }
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        const msg = parsePtyWsMessage(ev.data);
        if (!msg) return;
        if (msg.offset !== undefined && msg.offset >= offset) {
          offset = msg.offset;
        }
        if (msg.type === "data" && msg.data_b64) {
          const decoded = decodeUtf8Base64(msg.data_b64);
          if (decoded) loginTermRef.current?.write(decoded);
        }
        const rawState = (msg.state ?? "").trim().toLowerCase();
        const nextState: AiCliLoginStatus["state"] =
          rawState === "done" || rawState === "failed"
            ? rawState
            : msg.type === "exit"
              ? msg.error
                ? "failed"
                : "done"
              : "running";
        setCliLoginStatus((prev) => ({
          login_id: loginId,
          state: nextState,
          output: prev?.output ?? "",
          urls: msg.urls ? [...msg.urls] : (prev?.urls ?? []),
          device_code: msg.device_code !== undefined ? msg.device_code : (prev?.device_code ?? ""),
          profile_dir: msg.profile_dir !== undefined ? msg.profile_dir : (prev?.profile_dir ?? ""),
          error: msg.error !== undefined ? msg.error : (prev?.error ?? ""),
        }));
        if (msg.type === "exit" || nextState !== "running") {
          finished = true;
          setCliLoginSession(null);
          ws.close();
          if (nextState === "done") {
            refreshAccountAfterCliLogin(accountId);
          }
        }
      };

      ws.onerror = () => {
        // Handled in onclose
      };

      ws.onclose = () => {
        if (loginWsRef.current === ws) loginWsRef.current = null;
        if (cancelled || finished) return;
        if (!opened) {
          startHttpPoll();
          return;
        }
        if (reconnectAttempts < 5) {
          reconnectAttempts += 1;
          const backoffMs = Math.min(3000, 500 * reconnectAttempts);
          timer = globalThis.setTimeout(connectWs, backoffMs);
        } else {
          startHttpPoll();
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (timer !== undefined) globalThis.clearTimeout(timer);
      const activeWs = loginWsRef.current;
      if (activeWs) {
        loginWsRef.current = null;
        try {
          activeWs.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [cliLoginSession]);

  const resetCliLoginUi = () => {
    setCliLoginSession(null);
    setCliLoginStatus(null);
    setCliLoginStartError("");
    setCliLoginUsingWs(false);
    loginTermRef.current?.reset();
  };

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
    if (!savedAccount || savedAccount.vendor !== nextVendor || savedAccount.engine !== nextEngine) {
      setLiveModels([]);
    } else {
      setLiveModels(savedAccount.available_models ?? []);
    }
  };

  const applyCliPreset = (targetEngine: AiEngine) => {
    const preset = cliPresetFor(targetEngine);
    if (preset) {
      setCliCommand(preset.cli_command);
      setCliArgsText(formatLines(preset.cli_args));
      setCliResumeArgsText(formatLines(preset.cli_resume_args));
      setCliLoginArgsText(formatLines(preset.cli_login_args));
      setCliEnvText(formatEnvMap(preset.cli_env));
    } else {
      setCliCommand("");
      setCliArgsText("");
      setCliResumeArgsText("");
      setCliLoginArgsText("");
      setCliEnvText("");
    }
  };

  const isCliFieldsUntouchedOrPreset = (prevEngine: AiEngine): boolean => {
    const allEmpty =
      cliCommand.trim() === "" &&
      cliArgsText.trim() === "" &&
      cliResumeArgsText.trim() === "" &&
      cliLoginArgsText.trim() === "" &&
      cliEnvText.trim() === "";
    if (allEmpty) return true;
    const preset = cliPresetFor(prevEngine);
    if (!preset) return false;
    if (cliCommand.trim() !== preset.cli_command) return false;
    if (JSON.stringify(splitLines(cliArgsText)) !== JSON.stringify(preset.cli_args)) return false;
    if (JSON.stringify(splitLines(cliResumeArgsText)) !== JSON.stringify(preset.cli_resume_args)) return false;
    if (JSON.stringify(splitLines(cliLoginArgsText)) !== JSON.stringify(preset.cli_login_args)) return false;
    if (!envParsed.ok) return false;
    return JSON.stringify(envParsed.value) === JSON.stringify(preset.cli_env);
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

  const syncDefaultWorkerLabels = (prevKind: AiAccountKind, nextKind: AiAccountKind) => {
    if (!isNew || prevKind === nextKind) return;
    const prevDefault = prevKind === "oauth_cli" ? "cli" : "";
    if (workerLabelsText.trim() === prevDefault) {
      setWorkerLabelsText(nextKind === "oauth_cli" ? "cli" : "");
    }
  };

  const pickDefaultInferModel = (): InferModelOption | undefined =>
    availableInferModels.find((m) => m.enabled && m.chat_enabled) ??
    availableInferModels.find((m) => m.enabled) ??
    availableInferModels[0];

  const handleInferModelChange = (nextId: string) => {
    const prevModel = matchedInferModel?.model ?? "";
    setInferModelId(nextId);
    const nextOption = availableInferModels.find((m) => m.id === nextId);
    if (nextOption?.model && (!defaultModel.trim() || defaultModel.trim() === prevModel)) {
      setDefaultModel(nextOption.model);
      setCustomDefaultMode(false);
    }
  };

  const handleVendorChange = (nextVendor: AiVendor) => {
    if (nextVendor !== "infer") setLastCloudVendor(nextVendor);
    const nextKind = normalizeKindFor(nextVendor, kind);
    const nextEngine = defaultEngineFor(nextVendor, nextKind);
    setVendor(nextVendor);
    setKind(nextKind);
    setEngine(nextEngine);
    const nextAuth = normalizeAuthMethodFor(nextKind, authMethod);
    setAuthMethod(nextAuth);
    if (nextAuth !== "profile") resetCliLoginUi();
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncDefaultWorkerLabels(kind, nextKind);
    syncCliPreset(engine, nextEngine);
    syncLiveModels(nextVendor, nextEngine);
  };

  const handleKindChange = (nextKindRaw: AiAccountKind) => {
    if (nextKindRaw === "infer") {
      if (vendor !== "infer") setLastCloudVendor(vendor);
      setVendor("infer");
      setKind("infer");
      setEngine("infer");
      setAuthMethod("infer");
      resetCliLoginUi();
      syncDefaultWorkerLabels(kind, "infer");
      setLiveModels([]);
      if (!inferModelId.trim()) {
        const def = pickDefaultInferModel();
        if (def) {
          setInferModelId(def.id);
          if (def.model && !defaultModel.trim()) {
            setDefaultModel(def.model);
            setCustomDefaultMode(false);
          }
        }
      }
      return;
    }
    const candidateVendor: AiVendor = vendor === "infer" ? lastCloudVendor : vendor;
    const nextVendor: AiVendor = allowedKindsFor(candidateVendor).includes(nextKindRaw) ? candidateVendor : "anthropic";
    setLastCloudVendor(nextVendor);
    const nextKind = normalizeKindFor(nextVendor, nextKindRaw);
    const nextEngine = defaultEngineFor(nextVendor, nextKind);
    setVendor(nextVendor);
    setKind(nextKind);
    setEngine(nextEngine);
    const nextAuth: AiAuthMethod = nextKind === "api_key" ? "key" : "profile";
    setAuthMethod(nextAuth);
    if (nextAuth !== "profile") resetCliLoginUi();
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncDefaultWorkerLabels(kind, nextKind);
    syncCliPreset(engine, nextEngine);
    syncLiveModels(nextVendor, nextEngine);
  };

  const handleEngineChange = (nextEngineRaw: AiEngine) => {
    const nextEngine = normalizeEngineFor(vendor, kind, nextEngineRaw);
    setEngine(nextEngine);
    syncCliPreset(engine, nextEngine);
    syncLiveModels(vendor, nextEngine);
  };

  const handleAuthMethodChange = (nextAuth: AiAuthMethod) => {
    setAuthMethod(nextAuth);
    if (nextAuth !== "profile") {
      resetCliLoginUi();
    }
  };

  const engineLabel = (eng: AiEngine): string => {
    if (eng === "api") return t("agt.ai.engine.api");
    if (eng === "custom") return t("agt.ai.engine.custom");
    return eng;
  };

  const inferOptionModels = isInfer
    ? mergeUniqueModels(matchedInferModel?.models, matchedInferModel?.model ? [matchedInferModel.model] : [])
    : [];
  const catalogModels = isInfer ? inferOptionModels : catalogModelsFor(vendor, engine);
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

  const buildPayload = (): AiAccountInput | null => {
    const cleanName = name.trim();
    if (!NAME_RE.test(cleanName)) {
      setError(t("agt.ai.errName"));
      return null;
    }
    if (isInfer && !inferModelId.trim()) {
      setError(t("agt.ai.errInferModelId"));
      return null;
    }
    if (showCliConfig && !envParsed.ok) {
      setCliDetailsOpen(true);
      setError(cliEnvError);
      return null;
    }
    const normalizedVendor: AiVendor = isInfer ? "infer" : vendor;
    const normalizedKind: AiAccountKind = isInfer ? "infer" : normalizeKindFor(normalizedVendor, kind);
    const normalizedEngine: AiEngine = isInfer ? "infer" : normalizeEngineFor(normalizedVendor, normalizedKind, engine);
    const normalizedAuthMethod: AiAuthMethod = isInfer ? "infer" : normalizeAuthMethodFor(normalizedKind, authMethod);
    const directApi = normalizedKind === "api_key" && normalizedEngine === "api";
    const includeCliValues = !isInfer && showCliConfig && (!directApi || cliCommand.trim() !== "");
    return {
      name: cleanName,
      vendor: normalizedVendor,
      kind: normalizedKind,
      engine: normalizedEngine,
      holder: savedAccount?.holder ?? "",
      plan: savedAccount?.plan ?? "",
      auth_method: normalizedAuthMethod,
      infer_model_id: isInfer ? inferModelId.trim() : "",
      ...(normalizedAuthMethod === "key" && secret.trim() ? { auth_secret: secret.trim() } : {}),
      enabled,
      drain: savedAccount?.drain ?? false,
      max_concurrent: normalizedKind === "oauth_cli" ? 1 : Math.max(1, Math.min(16, Number(maxConcurrent) || 1)),
      priority: Math.max(0, Math.min(1000, Number(priority) || 100)),
      cooldown_sec: Math.max(30, Math.min(86400, Number(cooldownSec) || 300)),
      default_model: defaultModel.trim(),
      allowed_models: mergeUniqueModels(allowedModels, splitList(customAllowedInput)),
      base_url: isInfer ? "" : baseUrl.trim(),
      proxy_url: isInfer ? "" : proxyUrl.trim(),
      server: server.trim(),
      profile_dir: "",
      worker_labels: isInfer ? [] : parseWorkerLabels(workerLabelsText),
      daily_token_limit: Math.max(0, Number(dailyTokens) || 0),
      monthly_token_limit: Math.max(0, Number(monthlyTokens) || 0),
      monthly_budget_usd: 0,
      cli_command: includeCliValues ? cliCommand.trim() : "",
      cli_args: includeCliValues ? splitLines(cliArgsText) : [],
      cli_resume_args: includeCliValues ? splitLines(cliResumeArgsText) : [],
      cli_login_args: includeCliValues ? splitLines(cliLoginArgsText) : [],
      cli_profile_env: "",
      cli_env: includeCliValues && envParsed.ok ? envParsed.value : {},
    };
  };

  const persistAccount = async (): Promise<AiAccount | null> => {
    const payload = buildPayload();
    if (!payload) return null;
    setError("");
    const saved = await onSubmit(payload, isNew, savedAccount?.version);
    setSavedAccount(saved);
    return saved;
  };

  const submit = async () => {
    setBusy(true);
    try {
      const saved = await persistAccount();
      if (saved) onClose();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleStartCliLogin = async () => {
    setCliLoginStartError("");
    setCliLoginStatus(null);
    setCliLoginSession(null);
    setCliLoginStarting(true);
    try {
      const saved = await persistAccount();
      if (!saved) return;
      const started = await startAiCliLogin(saved.name);
      if (!started.login_id) {
        setCliLoginStartError(t("agt.ai.cliLoginFailedGeneric"));
        return;
      }
      setCliLoginStatus({
        login_id: started.login_id,
        state: "running",
        output: "",
        urls: [],
        device_code: "",
        profile_dir: saved.profile_dir,
        error: "",
      });
      setCliLoginSession({ accountId: saved.name, loginId: started.login_id });
    } catch (e) {
      setCliLoginStartError(formatError(e));
    } finally {
      setCliLoginStarting(false);
    }
  };

  const handleCancelCliLogin = async () => {
    if (!cliLoginSession) return;
    setCliLoginCancelling(true);
    try {
      await sendAiCliLoginInput(cliLoginSession.accountId, cliLoginSession.loginId, "", true);
      const latest = await pollAiCliLogin(cliLoginSession.accountId, cliLoginSession.loginId);
      setCliLoginStatus(latest);
      if (latest.state !== "running") {
        setCliLoginSession(null);
        if (latest.state === "done") {
          refreshAccountAfterCliLogin(cliLoginSession.accountId);
        }
      }
    } catch (e) {
      setCliLoginStartError(formatError(e));
    } finally {
      setCliLoginCancelling(false);
    }
  };

  const handleCopyDeviceCode = async (code: string) => {
    try {
      await globalThis.navigator.clipboard.writeText(code);
      setCopiedDeviceCode(true);
      globalThis.setTimeout(() => setCopiedDeviceCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const formatProfileSize = (bytes: number): string => {
    if (bytes >= 1024) {
      const kb = bytes >= 10 * 1024 ? Math.round(bytes / 1024) : Number((bytes / 1024).toFixed(1));
      return t("agt.skills.sizeKb", { n: kb });
    }
    return t("agt.skills.sizeBytes", { n: Math.max(0, Math.round(bytes)) });
  };

  const hasProfileBundle = Boolean(savedAccount?.has_profile_bundle);
  const profileSavedText = (() => {
    if (!hasProfileBundle || !savedAccount) return "";
    const files = savedAccount.profile_files_count ?? 0;
    const bytes = savedAccount.profile_size_bytes ?? 0;
    if (files > 0 || bytes > 0) {
      return t("agt.ai.profileBundleSavedMeta", {
        files,
        size: formatProfileSize(bytes),
      });
    }
    return t("agt.ai.profileBundleSaved");
  })();

  const profileUpdatedMeta = (() => {
    if (!hasProfileBundle || !savedAccount) return "";
    const parts: string[] = [];
    if (savedAccount.profile_updated_at && savedAccount.profile_updated_at > 0) {
      parts.push(
        new Date(savedAccount.profile_updated_at * 1000).toLocaleString([], {
          dateStyle: "short",
          timeStyle: "short",
        }),
      );
    }
    if (savedAccount.profile_updated_by?.trim()) {
      parts.push(savedAccount.profile_updated_by.trim());
    }
    return parts.join(" · ");
  })();

  return (
    <Dialog
      wide
      firm
      title={isNew ? t("agt.ai.dialogNew") : t("agt.ai.dialogEdit", { name: savedAccount.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("agt.common.cancel")}</Button>
          <Button primary busy={busy} disabled={cliLoginStarting} onClick={() => void submit()}>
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
            <label htmlFor={`${id}-kind`}>{t("agt.ai.fieldKind")}</label>
            <select id={`${id}-kind`} value={kind} onChange={(e) => handleKindChange(e.target.value as AiAccountKind)}>
              {allKinds.map((k) => (
                <option key={k} value={k}>
                  {t(`agt.ai.kind.${k}`)}
                </option>
              ))}
            </select>
            {!isInfer && !showEngineField && <span className="agt-meta">{t("agt.ai.engine.api")}</span>}
          </div>

          {isInfer ? (
            <div className="agt-field wide">
              <label htmlFor={`${id}-inferm`}>{t("agt.ai.fieldInferModel")}</label>
              {availableInferModels.length > 0 ? (
                <>
                  <select
                    id={`${id}-inferm`}
                    value={customInferModelMode ? OTHER_MODEL_VALUE : inferModelId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === OTHER_MODEL_VALUE) {
                        setCustomInferModelMode(true);
                      } else {
                        setCustomInferModelMode(false);
                        handleInferModelChange(val);
                      }
                    }}
                  >
                    <option value="">{t("agt.common.none")}</option>
                    {availableInferModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatInferOptionLabel(m)}
                      </option>
                    ))}
                    {inferModelId.trim() && !availableInferModels.some((m) => m.id === inferModelId.trim()) && (
                      <option value={inferModelId.trim()}>{inferModelId.trim()}</option>
                    )}
                    <option value={OTHER_MODEL_VALUE}>{t("agt.ai.fieldInferModelOther")}</option>
                  </select>
                  {customInferModelMode && (
                    <input
                      className="agt-custom-input"
                      type="text"
                      placeholder={t("agt.ai.fieldInferModelPlaceholder")}
                      value={inferModelId}
                      onChange={(e) => setInferModelId(e.target.value)}
                    />
                  )}
                  <span className="agt-meta">{t("agt.ai.fieldInferModelHint")}</span>
                </>
              ) : (
                <>
                  <input
                    id={`${id}-inferm`}
                    type="text"
                    placeholder={t("agt.ai.fieldInferModelPlaceholder")}
                    value={inferModelId}
                    onChange={(e) => setInferModelId(e.target.value)}
                  />
                  <span className="agt-meta">{t("agt.ai.fieldInferModelEmptyHint")}</span>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="agt-field">
                <label htmlFor={`${id}-vendor`}>{t("agt.ai.fieldVendor")}</label>
                <select
                  id={`${id}-vendor`}
                  value={vendor}
                  onChange={(e) => handleVendorChange(e.target.value as AiVendor)}
                >
                  <option value="anthropic">{t("agt.ai.vendor.anthropic")}</option>
                  <option value="openai">{t("agt.ai.vendor.openai")}</option>
                  <option value="google">{t("agt.ai.vendor.google")}</option>
                  <option value="minimax">{t("agt.ai.vendor.minimax")}</option>
                  <option value="openrouter">{t("agt.ai.vendor.openrouter")}</option>
                  <option value="custom">{t("agt.ai.vendor.custom")}</option>
                </select>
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

              <div className={`agt-field${isOauthCli && authMethod === "profile" ? " wide" : ""}`}>
                <label htmlFor={`${id}-authm`}>{t("agt.ai.fieldAuthMethod")}</label>
                <select
                  id={`${id}-authm`}
                  disabled={allowedAuthMethods.length <= 1}
                  value={authMethod}
                  onChange={(e) => handleAuthMethodChange(e.target.value as AiAuthMethod)}
                >
                  {allowedAuthMethods.map((m) => (
                    <option key={m} value={m}>
                      {t(`agt.ai.authMethod.${m}`)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {authMethod === "key" && (
            <div className={`agt-field${!showEngineField ? " wide" : ""}`}>
              <label htmlFor={`${id}-secret`}>{t("agt.ai.fieldSecretToken")}</label>
              <input
                id={`${id}-secret`}
                type="password"
                autoComplete="new-password"
                value={secret}
                placeholder={savedAccount?.has_secret ? "••••••••" : ""}
                onChange={(e) => setSecret(e.target.value)}
              />
              <span className="agt-meta">
                {savedAccount?.has_secret ? t("agt.ai.fieldSecretTokenSet") : t("agt.ai.fieldSecretTokenNew")}
              </span>
            </div>
          )}

          {isApiKey && vendor === "custom" && (
            <div className="agt-field wide">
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
                <label htmlFor={`${id}-wlabels`}>{t("agt.ai.fieldWorkerLabels")}</label>
                <input
                  id={`${id}-wlabels`}
                  type="text"
                  placeholder={t("agt.ai.fieldWorkerLabelsPlaceholder")}
                  value={workerLabelsText}
                  onChange={(e) => setWorkerLabelsText(e.target.value)}
                />
                <span className="agt-meta">{t("agt.ai.fieldWorkerLabelsHint")}</span>
              </div>

              {authMethod === "profile" && (
                <div className="agt-field wide">
                  <label>{t("agt.ai.profileBundleTitle")}</label>
                  <div className="agt-profile-box">
                    <div className="agt-profile-info">
                      {hasProfileBundle ? (
                        <>
                          <div className="agt-profile-status">
                            <span className="agt-badge ok">{profileSavedText}</span>
                          </div>
                          {profileUpdatedMeta && (
                            <span className="agt-meta">
                              {t("agt.ai.profileBundleUpdated", { when: profileUpdatedMeta })}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="agt-meta">{t("agt.ai.profileBundleEmpty")}</span>
                      )}
                    </div>
                    <Button
                      small
                      primary
                      busy={cliLoginStarting}
                      disabled={busy || cliLoginSession !== null}
                      onClick={() => void handleStartCliLogin()}
                    >
                      {cliLoginStarting
                        ? t("agt.ai.cliLoginStarting")
                        : hasProfileBundle
                          ? t("agt.ai.cliReloginBtn")
                          : t("agt.ai.cliLoginBtn")}
                    </Button>
                  </div>
                </div>
              )}

              {authMethod === "profile" && (cliLoginStartError || cliLoginStatus) && (
                <div className="agt-field wide">
                  {cliLoginStartError && (
                    <div className="nt err" role="alert">
                      {cliLoginStartError}
                    </div>
                  )}

                  {cliLoginStatus && (
                    <div className="agt-device-box" role="status">
                      <div className="agt-field-head">
                        <strong>{t("agt.ai.cliLoginTitle")}</strong>
                        {cliLoginStatus.state === "running" && (
                          <span className="agt-meta">{t("agt.ai.cliLoginRunning")}</span>
                        )}
                      </div>

                      {cliLoginStatus.urls.length > 0 && (
                        <div className="agt-cli-login-urls">
                          {cliLoginStatus.urls.map((u) => (
                            <a
                              key={u}
                              className="btn s pri primary"
                              href={u}
                              target="_blank"
                              rel="noreferrer"
                              title={u}
                            >
                              {t("agt.ai.cliLoginOpenUrl")}
                            </a>
                          ))}
                        </div>
                      )}

                      {cliLoginStatus.device_code && (
                        <div className="agt-device-code-row">
                          <code className="agt-device-code">{cliLoginStatus.device_code}</code>
                          <Button small onClick={() => void handleCopyDeviceCode(cliLoginStatus.device_code)}>
                            {copiedDeviceCode ? t("agt.ai.cliLoginCopied") : t("agt.ai.cliLoginCopyCode")}
                          </Button>
                        </div>
                      )}

                      <CliTerminal
                        terminalRef={loginTermRef}
                        sessionKey={cliLoginStatus.login_id}
                        height={320}
                        expandable={false}
                        title={t("agt.ai.cliLoginTitle")}
                        live={cliLoginStatus.state === "running"}
                        readOnly={cliLoginStatus.state !== "running"}
                        data={
                          cliLoginUsingWs
                            ? undefined
                            : (cliLoginStatus.pty_b64 ? decodeUtf8Base64(cliLoginStatus.pty_b64) : "") ||
                              cliLoginStatus.output
                        }
                        rawPty={Boolean(cliLoginUsingWs || cliLoginStatus.pty_b64)}
                        onInput={
                          cliLoginSession && cliLoginStatus.state === "running"
                            ? (raw) => {
                                const ws = loginWsRef.current;
                                if (ws && ws.readyState === globalThis.WebSocket.OPEN) {
                                  ws.send(JSON.stringify({ type: "input", data: raw }));
                                  return;
                                }
                                void sendAiCliLoginInput(
                                  cliLoginSession.accountId,
                                  cliLoginSession.loginId,
                                  raw,
                                  false,
                                  true,
                                );
                              }
                            : undefined
                        }
                        onResize={
                          cliLoginSession && cliLoginStatus.state === "running"
                            ? (cols, rows) => {
                                loginDimsRef.current = { cols, rows };
                                const ws = loginWsRef.current;
                                if (ws && ws.readyState === globalThis.WebSocket.OPEN) {
                                  ws.send(JSON.stringify({ type: "resize", cols, rows }));
                                  return;
                                }
                                void sendAiCliLoginInput(
                                  cliLoginSession.accountId,
                                  cliLoginSession.loginId,
                                  "",
                                  false,
                                  false,
                                  cols,
                                  rows,
                                );
                              }
                            : undefined
                        }
                      />

                      {cliLoginStatus.state === "running" && cliLoginSession && (
                        <div className="agt-row">
                          <Button small busy={cliLoginCancelling} onClick={() => void handleCancelCliLogin()}>
                            {t("agt.ai.cliLoginCancel")}
                          </Button>
                        </div>
                      )}

                      {cliLoginStatus.state === "done" && (
                        <div className="nt ok" role="status">
                          {t("agt.ai.cliLoginDone")}
                        </div>
                      )}

                      {cliLoginStatus.state === "failed" && (
                        <div className="nt err" role="alert">
                          {cliLoginStatus.error || t("agt.ai.cliLoginFailedGeneric")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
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

              <div className="agt-field wide">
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
                <label htmlFor={`${id}-clilogin`}>{t("agt.ai.fieldCliLoginArgs")}</label>
                <textarea
                  id={`${id}-clilogin`}
                  rows={3}
                  value={cliLoginArgsText}
                  onChange={(e) => setCliLoginArgsText(e.target.value)}
                />
                <span className="agt-meta">{t("agt.ai.fieldCliLoginArgsHint")}</span>
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-clienv`}>{t("agt.ai.fieldCliEnv")}</label>
                <textarea
                  id={`${id}-clienv`}
                  rows={3}
                  className={cliEnvError ? "agt-bad" : undefined}
                  placeholder="CLAUDE_CONFIG_DIR={profile_dir}"
                  value={cliEnvText}
                  onChange={(e) => setCliEnvText(e.target.value)}
                />
                {cliEnvError ? (
                  <span className="agt-field-err" role="alert">
                    {cliEnvError}
                  </span>
                ) : (
                  <span className="agt-meta">{t("agt.ai.fieldCliEnvHint", { profile_dir: "{profile_dir}" })}</span>
                )}
              </div>
            </div>
          </details>
        )}

        <details className="agt-details">
          <summary>{t("agt.ai.advanced")}</summary>
          <div className="agt-form-grid agt-details-body">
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

            {(isApiKey || isInfer) && (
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

                {isApiKey && (
                  <div className="agt-field">
                    <label htmlFor={`${id}-wlabels`}>{t("agt.ai.fieldWorkerLabels")}</label>
                    <input
                      id={`${id}-wlabels`}
                      type="text"
                      placeholder={t("agt.ai.fieldWorkerLabelsPlaceholder")}
                      value={workerLabelsText}
                      onChange={(e) => setWorkerLabelsText(e.target.value)}
                    />
                    <span className="agt-meta">{t("agt.ai.fieldWorkerLabelsHint")}</span>
                  </div>
                )}
              </>
            )}

            {!isInfer && !(isApiKey && vendor === "custom") && (
              <div className="agt-field">
                <label htmlFor={`${id}-base`}>{t("agt.ai.fieldBaseUrl")}</label>
                <input id={`${id}-base`} type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
              </div>
            )}

            {!isInfer && (
              <div className="agt-field">
                <label htmlFor={`${id}-proxy`}>{t("agt.ai.fieldProxyUrl")}</label>
                <input id={`${id}-proxy`} type="text" value={proxyUrl} onChange={(e) => setProxyUrl(e.target.value)} />
              </div>
            )}
          </div>
        </details>
      </div>
    </Dialog>
  );
}
