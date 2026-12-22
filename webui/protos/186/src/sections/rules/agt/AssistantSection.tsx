import { useEffect, useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Card, Segment } from "../parts";
import { fetchAiAccountModels } from "./api";
import { catalogModelsFor, mergeUniqueModels, modelDisplayLabel, OTHER_MODEL_VALUE } from "./modelCatalog";
import type {
  AiAccount,
  AssistantConfig,
  AssistantConfigInput,
  AssistantSourceKind,
  InferModelOption,
  PlanConfirmMode,
} from "./types";

interface Props {
  config: AssistantConfig;
  aiAccounts: readonly AiAccount[];
  inferModels: readonly InferModelOption[];
  onSave: (input: AssistantConfigInput, version?: string) => Promise<void>;
}

export function AssistantSection({ config, aiAccounts, inferModels, onSave }: Props) {
  const t = useT();
  const idPrefix = useId();
  const [sourceKind, setSourceKind] = useState<AssistantSourceKind>(config.source_kind);
  const [accountId, setAccountId] = useState<string>(config.account_id ?? "");
  const [modelId, setModelId] = useState<string>(config.model_id ?? "");
  const [defaultModel, setDefaultModel] = useState<string>(config.default_model);
  const [customModelMode, setCustomModelMode] = useState<boolean>(false);
  const [liveModelsState, setLiveModelsState] = useState<{ account: string; models: string[] }>({
    account: "",
    models: [],
  });
  const [workspaceRoot, setWorkspaceRoot] = useState<string>(config.workspace_root);
  const [idleTimeout, setIdleTimeout] = useState<string>(String(config.idle_timeout_sec));
  const [confirmMode, setConfirmMode] = useState<PlanConfirmMode>(config.plan_confirm_mode);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string>("");

  const enabledAccounts = aiAccounts.filter((a) => a.enabled && !a.drain);
  const chatModels = inferModels.filter((m) => m.enabled && m.chat_enabled);

  const selectedAccount = enabledAccounts.find((a) => a.name === accountId);
  const selectedInfer = chatModels.find((m) => m.id === modelId);

  const selectedAccName = selectedAccount?.name ?? "";
  const selectedAccVendor = selectedAccount?.vendor ?? "custom";
  const selectedAccEngine = selectedAccount?.engine ?? "claude";

  useEffect(() => {
    if (sourceKind !== "account" || !selectedAccName) return;
    let cancelled = false;
    void fetchAiAccountModels(selectedAccName, selectedAccVendor, selectedAccEngine).then((res) => {
      if (!cancelled) setLiveModelsState({ account: selectedAccName, models: res.models });
    });
    return () => {
      cancelled = true;
    };
  }, [sourceKind, selectedAccName, selectedAccVendor, selectedAccEngine]);

  const liveAccountModels =
    sourceKind === "account" && liveModelsState.account === selectedAccName ? liveModelsState.models : [];

  const staleSource =
    (sourceKind === "account" && accountId !== "" && !selectedAccount) ||
    (sourceKind === "infer" && modelId !== "" && !selectedInfer);

  const handleSourceSwitch = (next: AssistantSourceKind) => {
    setSourceKind(next);
    setError("");
    setCustomModelMode(false);
    if (next === "account" && (!accountId || !enabledAccounts.some((a) => a.name === accountId))) {
      const first = enabledAccounts[0];
      setAccountId(first?.name ?? "");
      setDefaultModel("");
    }
    if (next === "infer" && (!modelId || !chatModels.some((m) => m.id === modelId))) {
      const first = chatModels[0];
      setModelId(first?.id ?? "");
      setDefaultModel("");
    }
  };

  const handleAccountChange = (name: string) => {
    setAccountId(name);
    setDefaultModel("");
    setCustomModelMode(false);
  };

  const handleSave = async () => {
    setError("");
    const timeoutNum = Number(idleTimeout);
    if (!Number.isInteger(timeoutNum) || timeoutNum < 60 || timeoutNum > 3600) {
      setError(t("agt.assistant.errTimeout"));
      return;
    }
    if (sourceKind === "account" && !selectedAccount) {
      setError(t("agt.assistant.errNoSource"));
      return;
    }
    if (sourceKind === "infer" && !selectedInfer) {
      setError(t("agt.assistant.errNoSource"));
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          source_kind: sourceKind,
          account_id: sourceKind === "account" ? accountId : null,
          model_id: sourceKind === "infer" ? modelId : null,
          default_model: defaultModel.trim(),
          workspace_root: workspaceRoot.trim(),
          idle_timeout_sec: timeoutNum,
          plan_confirm_mode: confirmMode,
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
        liveAccountModels,
        selectedAccount.available_models,
        catalogModelsFor(selectedAccount.vendor, selectedAccount.engine),
        defaultModel && !customModelMode ? [defaultModel] : [],
      )
    : defaultModel && !customModelMode
      ? [defaultModel]
      : [];

  const inferModelChoices = selectedInfer?.models ?? [];

  const accountDefaultOptionLabel = selectedAccount?.default_model
    ? t("agt.assistant.accountDefaultModel", { model: modelDisplayLabel(selectedAccount.default_model) })
    : t("agt.assistant.accountDefaultEmpty");

  return (
    <Card title={t("agt.assistant.cardTitle")}>
      <div className="agt-stack">
        <p className="sub">{t("agt.assistant.cardSub")}</p>

        {staleSource && <div className="nt warn">{t("agt.assistant.warnDisabled")}</div>}
        {error && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}

        <div className="agt-form-grid">
          <div className="agt-field wide">
            <label>{t("agt.assistant.sourceKind")}</label>
            <Segment<AssistantSourceKind>
              label={t("agt.assistant.sourceKind")}
              value={sourceKind}
              onChange={handleSourceSwitch}
              options={[
                { id: "account", label: t("agt.assistant.sourceAccount") },
                { id: "infer", label: t("agt.assistant.sourceInfer") },
              ]}
            />
          </div>

          {sourceKind === "account" ? (
            <div className="agt-field">
              <label htmlFor={`${idPrefix}-account`}>{t("agt.assistant.accountLabel")}</label>
              <select
                id={`${idPrefix}-account`}
                value={accountId}
                onChange={(e) => handleAccountChange(e.target.value)}
              >
                {enabledAccounts.length === 0 ? (
                  <option value="">{t("agt.assistant.accountEmpty")}</option>
                ) : (
                  enabledAccounts.map((acc) => (
                    <option key={acc.name} value={acc.name}>
                      {`${acc.name} · ${acc.vendor}`}
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div className="agt-field">
              <label htmlFor={`${idPrefix}-infer`}>{t("agt.assistant.inferLabel")}</label>
              <select
                id={`${idPrefix}-infer`}
                value={modelId}
                onChange={(e) => {
                  setModelId(e.target.value);
                  setDefaultModel("");
                  setCustomModelMode(false);
                }}
              >
                {chatModels.length === 0 ? (
                  <option value="">{t("agt.assistant.inferEmpty")}</option>
                ) : (
                  chatModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {`${m.name} (${m.mode} · ${m.model})`}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div className="agt-field">
            <label htmlFor={`${idPrefix}-model`}>{t("agt.assistant.defaultModel")}</label>
            {sourceKind === "account" ? (
              <>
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
              </>
            ) : inferModelChoices.length > 0 ? (
              <select id={`${idPrefix}-model`} value={defaultModel} onChange={(e) => setDefaultModel(e.target.value)}>
                <option value="">{t("agt.common.none")}</option>
                {inferModelChoices.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`${idPrefix}-model`}
                type="text"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
              />
            )}
            <span className="agt-meta">{t("agt.assistant.defaultModelHint")}</span>
          </div>

          <div className="agt-field">
            <label htmlFor={`${idPrefix}-ws`}>{t("agt.assistant.workspaceRoot")}</label>
            <input
              id={`${idPrefix}-ws`}
              type="text"
              value={workspaceRoot}
              onChange={(e) => setWorkspaceRoot(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${idPrefix}-idle`}>{t("agt.assistant.idleTimeout")}</label>
            <input
              id={`${idPrefix}-idle`}
              type="number"
              min={60}
              max={3600}
              value={idleTimeout}
              onChange={(e) => setIdleTimeout(e.target.value)}
            />
          </div>

          <div className="agt-field wide">
            <label htmlFor={`${idPrefix}-mode`}>{t("agt.assistant.planConfirmMode")}</label>
            <select
              id={`${idPrefix}-mode`}
              value={confirmMode}
              onChange={(e) => setConfirmMode(e.target.value as PlanConfirmMode)}
            >
              <option value="draft_confirm">{t("agt.assistant.modeDraftConfirm")}</option>
              <option value="read_only">{t("agt.assistant.modeReadOnly")}</option>
            </select>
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
