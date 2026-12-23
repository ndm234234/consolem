import { useEffect, useId, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Card } from "../parts";
import { fetchAiAccountModels } from "./api";
import { catalogModelsFor, mergeUniqueModels, modelDisplayLabel, OTHER_MODEL_VALUE } from "./modelCatalog";
import type { AiAccount, AssistantConfig, AssistantConfigInput, InferModelOption } from "./types";

interface Props {
  config: AssistantConfig;
  aiAccounts: readonly AiAccount[];
  inferModels: readonly InferModelOption[];
  onSave: (input: AssistantConfigInput, version?: string) => Promise<void>;
}

export function AssistantSection({ config, aiAccounts, inferModels, onSave }: Props) {
  const t = useT();
  const idPrefix = useId();
  const enabledAccounts = aiAccounts.filter((a) => a.enabled && !a.drain);

  const [accountId, setAccountId] = useState<string>(config.account_id ?? "");
  const [defaultModel, setDefaultModel] = useState<string>(config.default_model);
  const [customModelMode, setCustomModelMode] = useState<boolean>(false);
  const [liveModelsState, setLiveModelsState] = useState<{ account: string; models: string[] }>({
    account: "",
    models: [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string>("");

  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);
  const lastSavedRef = useRef<{ accountId: string; defaultModel: string }>({
    accountId: config.account_id ?? "",
    defaultModel: config.default_model.trim(),
  });
  const saveSeqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof globalThis.setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== undefined) globalThis.clearTimeout(debounceRef.current);
    };
  }, []);

  const selectedAccount = enabledAccounts.find((a) => a.name === accountId);
  const selectedAccName = selectedAccount?.name ?? "";
  const selectedAccVendor = selectedAccount?.vendor ?? "custom";
  const selectedAccEngine = selectedAccount?.engine ?? "claude";
  const selectedAccKind = selectedAccount?.kind ?? "oauth_cli";

  useEffect(() => {
    if (!selectedAccName || selectedAccKind === "infer") return;
    let cancelled = false;
    void fetchAiAccountModels(selectedAccName, selectedAccVendor, selectedAccEngine).then((res) => {
      if (!cancelled) setLiveModelsState({ account: selectedAccName, models: res.models });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedAccName, selectedAccKind, selectedAccVendor, selectedAccEngine]);

  const liveAccountModels =
    selectedAccKind !== "infer" && liveModelsState.account === selectedAccName ? liveModelsState.models : [];

  const matchedInfer =
    selectedAccount?.kind === "infer" && selectedAccount.infer_model_id
      ? inferModels.find((m) => m.id === selectedAccount.infer_model_id)
      : undefined;

  const legacyInferConfig = config.source_kind === "infer" && !config.account_id;
  const staleSource = accountId !== "" && !selectedAccount;

  const clearDebounce = () => {
    if (debounceRef.current !== undefined) {
      globalThis.clearTimeout(debounceRef.current);
      debounceRef.current = undefined;
    }
  };

  const persist = async (nextAccountId: string, nextDefaultModel: string) => {
    clearDebounce();
    const targetAcc = enabledAccounts.find((a) => a.name === nextAccountId);
    if (!targetAcc) {
      setError(t("agt.assistant.errNoSource"));
      return;
    }
    const cleanModel = nextDefaultModel.trim();
    const seq = ++saveSeqRef.current;
    setError("");
    setSaving(true);
    try {
      const cfg = configRef.current;
      await onSave(
        {
          source_kind: "account",
          account_id: targetAcc.name,
          model_id: null,
          default_model: cleanModel,
          workspace_root: cfg.workspace_root || "",
          idle_timeout_sec: 600,
          plan_confirm_mode: "draft_confirm",
        },
        cfg.version,
      );
      if (seq !== saveSeqRef.current) return;
      lastSavedRef.current = { accountId: targetAcc.name, defaultModel: cleanModel };
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      if (seq !== saveSeqRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === saveSeqRef.current) setSaving(false);
    }
  };

  const handleAccountChange = (nextName: string) => {
    setAccountId(nextName);
    setDefaultModel("");
    setCustomModelMode(false);
    setError("");
    if (nextName) {
      void persist(nextName, "");
    }
  };

  const handleModelSelectChange = (val: string) => {
    if (val === OTHER_MODEL_VALUE) {
      setCustomModelMode(true);
      return;
    }
    setCustomModelMode(false);
    setDefaultModel(val);
    if (selectedAccount) {
      void persist(selectedAccount.name, val);
    }
  };

  const handleCustomModelChange = (val: string) => {
    setDefaultModel(val);
    clearDebounce();
    if (!selectedAccount) return;
    const accName = selectedAccount.name;
    debounceRef.current = globalThis.setTimeout(() => {
      debounceRef.current = undefined;
      void persist(accName, val);
    }, 400);
  };

  const flushCustomModel = (val: string) => {
    clearDebounce();
    if (!selectedAccount) return;
    const clean = val.trim();
    if (lastSavedRef.current.accountId === selectedAccount.name && lastSavedRef.current.defaultModel === clean) {
      return;
    }
    void persist(selectedAccount.name, clean);
  };

  const accountModelChoices = selectedAccount
    ? mergeUniqueModels(
        selectedAccount.allowed_models,
        selectedAccount.default_model ? [selectedAccount.default_model] : [],
        matchedInfer?.models,
        matchedInfer?.model ? [matchedInfer.model] : [],
        liveAccountModels,
        selectedAccount.available_models,
        catalogModelsFor(selectedAccount.vendor, selectedAccount.engine),
        defaultModel && !customModelMode ? [defaultModel] : [],
      )
    : defaultModel && !customModelMode
      ? [defaultModel]
      : [];

  const accountDefaultOptionLabel = selectedAccount?.default_model
    ? t("agt.assistant.accountDefaultModel", { model: modelDisplayLabel(selectedAccount.default_model) })
    : t("agt.assistant.accountDefaultEmpty");

  const accountOptionLabel = (acc: AiAccount): string => {
    if (acc.kind === "infer") {
      return acc.infer_model_id
        ? `${acc.name} · ${t("agt.ai.badgeInfer")} (${acc.infer_model_id})`
        : `${acc.name} · ${t("agt.ai.badgeInfer")}`;
    }
    return `${acc.name} · ${t(`agt.ai.vendor.${acc.vendor}`)}`;
  };

  return (
    <Card title={t("agt.assistant.cardTitle")}>
      <div className="agt-stack">
        <p className="sub">{t("agt.assistant.cardSub")}</p>

        {legacyInferConfig && <div className="nt warn">{t("agt.assistant.warnLegacyInfer")}</div>}
        {!legacyInferConfig && staleSource && <div className="nt warn">{t("agt.assistant.warnDisabled")}</div>}
        {error && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}

        <div className="agt-form-grid">
          <div className="agt-field">
            <label htmlFor={`${idPrefix}-account`}>{t("agt.assistant.accountLabel")}</label>
            <select id={`${idPrefix}-account`} value={accountId} onChange={(e) => handleAccountChange(e.target.value)}>
              {enabledAccounts.length === 0 ? (
                <option value="">{t("agt.assistant.accountEmpty")}</option>
              ) : (
                <>
                  {!selectedAccount && <option value="">{t("agt.common.none")}</option>}
                  {enabledAccounts.map((acc) => (
                    <option key={acc.name} value={acc.name}>
                      {accountOptionLabel(acc)}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${idPrefix}-model`}>{t("agt.assistant.defaultModel")}</label>
            <select
              id={`${idPrefix}-model`}
              value={customModelMode ? OTHER_MODEL_VALUE : defaultModel}
              onChange={(e) => handleModelSelectChange(e.target.value)}
            >
              <option value="">{accountDefaultOptionLabel}</option>
              {accountModelChoices.map((m) => (
                <option key={m} value={m}>
                  {modelDisplayLabel(m)}
                </option>
              ))}
              <option value={OTHER_MODEL_VALUE}>{t("agt.ai.modelOther")}</option>
            </select>
            {customModelMode && (
              <input
                className="agt-custom-input"
                type="text"
                placeholder={t("agt.ai.modelCustomPlaceholder")}
                value={defaultModel}
                onChange={(e) => handleCustomModelChange(e.target.value)}
                onBlur={(e) => flushCustomModel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    flushCustomModel(e.currentTarget.value);
                  }
                }}
              />
            )}
            <span className="agt-meta">{t("agt.assistant.defaultModelHint")}</span>
          </div>
        </div>

        {(saving || savedAt) && (
          <div className="agt-row" role="status">
            {saving ? (
              <span className="agt-meta">{t("agt.assistant.saving")}</span>
            ) : (
              savedAt && <span className="agt-badge ok">{t("agt.assistant.saved", { time: savedAt })}</span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
