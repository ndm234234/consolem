import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { RefField } from "../../../form/RefField";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import {
  allowedEnginesFor,
  allowedKindsFor,
  catalogModelsFor,
  isKnownVendor,
  mergeUniqueModels,
  modelDisplayLabel,
  OTHER_MODEL_VALUE,
  VENDORS,
} from "./modelCatalog";
import type { FieldSchema } from "../../../form/schema";
import { aiSecrets, changedOf, numberOf } from "./forms";
import { ChangedMeanwhile, NeedSecret } from "./units";
import type { AiAccount, AiAccountInput, AiAccountKind, AiAuthMethod, AiEngine, AiVendor } from "./types";

interface Props {
  editing: AiAccount | null;
  onClose: () => void;
  onCreate: (input: AiAccountInput) => Promise<void>;
  /** Только то, что изменил человек */
  onUpdate: (account: AiAccount, patch: Partial<AiAccountInput>) => Promise<void>;
}

const SERVER: FieldSchema = { type: "string", "x-ref": { implements: ["vms.server/1"] } };
/** 0 — без предела */
const NO_LIMIT = { min: 0, max: Number.MAX_SAFE_INTEGER, usual: 0 };
const NAME_RE = /^[a-z][a-z0-9-]{0,62}$/;

/** Записанное значение — всегда среди вариантов: форма не меняет того, чего не менял человек. */
const withStored = <T,>(list: readonly T[], stored: T | undefined): readonly T[] =>
  stored === undefined || list.includes(stored) ? list : [...list, stored];
const oneOf = <T,>(list: readonly T[], value: T, usual: T): T => (list.includes(value) ? value : (list[0] ?? usual));

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function AiAccountDialog({ editing, onClose, onCreate, onUpdate }: Props) {
  const t = useT();
  const id = useId();
  const isNew = editing === null;
  const problemText = useProblemText();

  const initialVendor: AiVendor = editing?.vendor ?? "anthropic";
  const kindsFor = (v: AiVendor) =>
    withStored(allowedKindsFor(v), editing && editing.vendor === v ? editing.kind : undefined);
  const enginesFor = (v: AiVendor, k: AiAccountKind) =>
    withStored(
      allowedEnginesFor(v, k),
      editing && editing.vendor === v && editing.kind === k ? editing.engine : undefined,
    );
  const methodsFor = (k: AiAccountKind) =>
    withStored<AiAuthMethod>(
      k === "api_key" ? ["key", "password"] : ["profile", "key", "password"],
      editing?.kind === k ? editing.auth_method : undefined,
    );
  const initialKind: AiAccountKind = editing?.kind ?? "oauth_cli";
  const initialEngine: AiEngine = editing?.engine ?? enginesFor(initialVendor, initialKind)[0] ?? "api";
  const initialAuthMethod: AiAuthMethod = editing?.auth_method ?? "profile";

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
  const [baseUrl, setBaseUrl] = useState(editing?.base_url ?? "");
  const [proxyUrl, setProxyUrl] = useState(editing?.proxy_url ?? "");
  const [server, setServer] = useState(editing?.server ?? "");
  const [profileDir, setProfileDir] = useState(editing?.profile_dir ?? "");
  const [dailyTokens, setDailyTokens] = useState(String(editing?.daily_token_limit ?? 0));
  const [monthlyTokens, setMonthlyTokens] = useState(String(editing?.monthly_token_limit ?? 0));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const isApiKey = kind === "api_key";
  const isOauthCli = kind === "oauth_cli";
  const allowedKinds = kindsFor(vendor);
  const allowedEngines = enginesFor(vendor, kind);
  const allowedAuthMethods = methodsFor(kind);
  const showEngineField = !(allowedEngines.length === 1 && allowedEngines[0] === "api");
  const isDirectApi = isApiKey && engine === "api";
  const way = { auth_method: authMethod, vendor, base_url: baseUrl.trim(), proxy_url: proxyUrl.trim() };
  const secrets = aiSecrets(editing, way, { secret, password: authPassword });

  const syncLiveModels = (nextVendor: AiVendor, nextEngine: AiEngine) => {
    if (!editing || editing.vendor !== nextVendor || editing.engine !== nextEngine) {
      setLiveModels([]);
    } else {
      setLiveModels(editing.available_models);
    }
  };

  const handleVendorChange = (nextVendor: AiVendor) => {
    const nextKind = oneOf(kindsFor(nextVendor), kind, "api_key");
    const nextEngine = enginesFor(nextVendor, nextKind)[0] ?? "api";
    setVendor(nextVendor);
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod((prev) => oneOf(methodsFor(nextKind), prev, "key"));
    syncLiveModels(nextVendor, nextEngine);
  };

  const handleKindChange = (nextKind: AiAccountKind) => {
    const nextEngine = enginesFor(vendor, nextKind)[0] ?? "api";
    setKind(nextKind);
    setEngine(nextEngine);
    setAuthMethod(nextKind === "api_key" ? (authMethod === "password" ? "password" : "key") : "profile");
    syncLiveModels(vendor, nextEngine);
  };

  const handleEngineChange = (nextEngine: AiEngine) => {
    setEngine(nextEngine);
    syncLiveModels(vendor, nextEngine);
  };

  const serverField = (
    <RefField
      id={`${id}-server`}
      schema={SERVER}
      value={server ? [server] : []}
      multiple={false}
      bad={false}
      empty={t("agt.ai.serverAny")}
      self={null}
      onChange={([uid]) => setServer(uid ?? "")}
    />
  );

  const engineLabel = (eng: AiEngine): string => (eng === "api" ? t("agt.ai.engine.api") : eng);

  const catalogModels = catalogModelsFor(vendor, engine);
  const availableModels = mergeUniqueModels(liveModels, catalogModels);
  const defaultSelectModels = mergeUniqueModels(
    availableModels,
    allowedModels,
    defaultModel && !customDefaultMode ? [defaultModel] : [],
  );
  const chipModels = mergeUniqueModels(availableModels, allowedModels);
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
    // Имя готовой записи форма не меняет: и то, которое здесь не дали бы
    if (isNew && !NAME_RE.test(cleanName)) {
      setError(t("agt.ai.errName"));
      return;
    }
    setError("");
    setBusy(true);
    try {
      const sameWay = editing?.kind === kind && editing.engine === engine;
      const payload: AiAccountInput = {
        ...way,
        name: cleanName,
        kind,
        engine,
        holder: editing?.holder ?? "",
        plan: editing?.plan ?? "",
        ...secrets,
        ...(authMethod === "password" && { auth_username: authUsername.trim() }),
        enabled,
        drain: editing?.drain ?? false,
        // У подписки этого поля в форме нет: одна сессия, а в готовой записи — сколько записано
        max_concurrent: isApiKey
          ? numberOf(maxConcurrent, editing?.max_concurrent, { min: 1, max: 16, usual: 1 })
          : editing?.kind === kind
            ? editing.max_concurrent
            : 1,
        priority: numberOf(priority, editing?.priority, { min: 0, max: 1000, usual: 100 }),
        cooldown_sec: numberOf(cooldownSec, editing?.cooldown_sec, { min: 0, max: 86_400, usual: 300 }),
        default_model: defaultModel.trim(),
        allowed_models: mergeUniqueModels(allowedModels, splitList(customAllowedInput)),
        server: server.trim(),
        profile_dir: isOauthCli ? profileDir.trim() : isDirectApi && !sameWay ? "" : (editing?.profile_dir ?? ""),
        worker_labels: editing?.worker_labels ?? (isOauthCli ? ["cli"] : []),
        daily_token_limit: numberOf(dailyTokens, editing?.daily_token_limit, NO_LIMIT),
        monthly_token_limit: numberOf(monthlyTokens, editing?.monthly_token_limit, NO_LIMIT),
      };
      if (editing) await onUpdate(editing, changedOf(payload, editing));
      else await onCreate(payload);
      onClose();
    } catch (e) {
      setError(
        e instanceof NeedSecret
          ? t("agt.ai.errSecretAgain")
          : e instanceof ChangedMeanwhile
            ? t("agt.settings.changed")
            : problemText(e),
      );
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
              {withStored(VENDORS, editing?.vendor).map((v) => (
                <option key={v} value={v}>
                  {isKnownVendor(v) ? t(`agt.ai.vendor.${v}`) : v}
                </option>
              ))}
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
            {secrets.auth_secret === null && <span className="agt-meta">{t("agt.ai.dropsKey")}</span>}
            {secrets.auth_password_secret === null && <span className="agt-meta">{t("agt.ai.dropsPassword")}</span>}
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
                {serverField}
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
                min={0}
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
                  {serverField}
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
