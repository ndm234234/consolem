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

const NAME_RE = /^[a-z][a-z0-9-]{0,62}$/;

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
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

  const handleVendorChange = (nextVendor: AiVendor) => {
    const nextKind = normalizeKindFor(nextVendor, kind);
    const nextEngine = defaultEngineFor(nextVendor, nextKind);
    setVendor(nextVendor);
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod((prev) => normalizeAuthMethodFor(nextKind, prev));
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncLiveModels(nextVendor, nextEngine);
  };

  const handleKindChange = (nextKindRaw: AiAccountKind) => {
    const nextKind = normalizeKindFor(vendor, nextKindRaw);
    const nextEngine = defaultEngineFor(vendor, nextKind);
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod(nextKind === "api_key" ? (authMethod === "password" ? "password" : "key") : "profile");
    if (nextKind === "oauth_cli") setMaxConcurrent("1");
    syncLiveModels(vendor, nextEngine);
  };

  const handleEngineChange = (nextEngineRaw: AiEngine) => {
    const nextEngine = normalizeEngineFor(vendor, kind, nextEngineRaw);
    setEngine(nextEngine);
    syncLiveModels(vendor, nextEngine);
  };

  const engineLabel = (eng: AiEngine): string => (eng === "api" ? t("agt.ai.engine.api") : eng);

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
    setError("");
    setBusy(true);
    try {
      const normalizedKind = normalizeKindFor(vendor, kind);
      const normalizedEngine = normalizeEngineFor(vendor, normalizedKind, engine);
      const normalizedAuthMethod = normalizeAuthMethodFor(normalizedKind, authMethod);
      const directApi = normalizedKind === "api_key" && normalizedEngine === "api";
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

            {vendor !== "custom" && (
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
