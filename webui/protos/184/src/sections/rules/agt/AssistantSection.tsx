import { useEffect, useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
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

function resolveInitialAccountId(config: AssistantConfig, enabledAccounts: readonly AiAccount[]): string {
  if (config.account_id) return config.account_id;
  if (config.source_kind === "infer") {
    if (config.model_id) {
      const exact = enabledAccounts.find((a) => a.kind === "infer" && a.infer_model_id === config.model_id);
      if (exact) return exact.name;
    }
    const anyInfer = enabledAccounts.find((a) => a.kind === "infer");
    if (anyInfer) return anyInfer.name;
  }
  return enabledAccounts[0]?.name ?? "";
}

export function AssistantSection({ config, aiAccounts, inferModels, onSave }: Props) {
  const t = useT();
  const idPrefix = useId();
  const enabledAccounts = aiAccounts.filter((a) => a.enabled && !a.drain);

  const [accountId, setAccountId] = useState<string>(() => resolveInitialAccountId(config, enabledAccounts));
  const [defaultModel, setDefaultModel] = useState<string>(config.default_model);
  const [customModelMode, setCustomModelMode] = useState<boolean>(false);
  const [liveModelsState, setLiveModelsState] = useState<{ account: string; models: string[] }>({
    account: "",
    models: [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string>("");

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

  const handleAccountChange = (name: string) => {
    setAccountId(name);
    setDefaultModel("");
    setCustomModelMode(false);
    setError("");
  };

  const handleSave = async () => {
    setError("");
    if (!selectedAccount) {
      setError(t("agt.assistant.errNoSource"));
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          source_kind: "account",
          account_id: selectedAccount.name,
          model_id: null,
          default_model: defaultModel.trim(),
          workspace_root: config.workspace_root || "",
          idle_timeout_sec: 600,
          plan_confirm_mode: "draft_confirm",
        },
        config.version,
      );
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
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
              onChange={(e) => {
                const val = e.target.value;
                if (val === OTHER_MODEL_VALUE) {
                  setCustomModelMode(true);
                } else {
                  setCustomModelMode(false);
                  setDefaultModel(val);
                }
              }}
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
                onChange={(e) => setDefaultModel(e.target.value)}
              />
            )}
            <span className="agt-meta">{t("agt.assistant.defaultModelHint")}</span>
          </div>
        </div>

        <div className="agt-row">
          <Button primary busy={saving} onClick={() => void handleSave()}>
            {saving ? t("agt.assistant.saving") : t("agt.assistant.save")}
          </Button>
          {savedAt && <span className="agt-badge ok">{t("agt.assistant.saved", { time: savedAt })}</span>}
        </div>
      </div>
    </Card>
  );
}
