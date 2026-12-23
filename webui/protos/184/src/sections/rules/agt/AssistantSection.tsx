import { useEffect, useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import "../../../ui/block.css";
import { ChangeTable } from "../ChangeTable";
import type { Change } from "../changes";
import { Card } from "../parts";
import { fetchAiAccountModels } from "./api";
import { catalogModelsFor, mergeUniqueModels, modelDisplayLabel, OTHER_MODEL_VALUE } from "./modelCatalog";
import type { AiAccount, AssistantConfig, AssistantConfigInput, InferModelOption } from "./types";

export interface AssistantDraft {
  accountId: string;
  defaultModel: string;
}

interface SectionProps {
  config: AssistantConfig;
  draft: AssistantDraft | null;
  resetSeq: number;
  aiAccounts: readonly AiAccount[];
  inferModels: readonly InferModelOption[];
  onDraftChange: (next: AssistantDraft | null) => void;
}

interface FootProps {
  config: AssistantConfig;
  draft: AssistantDraft | null;
  aiAccounts: readonly AiAccount[];
  onReset: () => void;
  onApply: (input: AssistantConfigInput, version?: string) => Promise<AssistantConfig>;
}

type Translate = ReturnType<typeof useT>;

function formatAccountLabel(t: Translate, id: string, aiAccounts: readonly AiAccount[]): string {
  const clean = id.trim();
  if (!clean) return t("agt.common.none");
  const acc = aiAccounts.find((a) => a.name === clean);
  if (!acc) return clean;
  if (acc.kind === "infer") {
    return acc.infer_model_id
      ? `${acc.name} · ${t("agt.ai.badgeInfer")} (${acc.infer_model_id})`
      : `${acc.name} · ${t("agt.ai.badgeInfer")}`;
  }
  return `${acc.name} · ${t(`agt.ai.vendor.${acc.vendor}`)}`;
}

function formatSavedAccountLabel(t: Translate, config: AssistantConfig, aiAccounts: readonly AiAccount[]): string {
  if (config.account_id) return formatAccountLabel(t, config.account_id, aiAccounts);
  if (config.source_kind === "infer" && config.model_id) {
    return `${t("agt.ai.badgeInfer")} (${config.model_id})`;
  }
  return t("agt.common.none");
}

function formatModelLabel(t: Translate, model: string): string {
  const clean = model.trim();
  return clean ? modelDisplayLabel(clean) : t("agt.assistant.accountDefaultEmpty");
}

export function buildAssistantChanges(
  t: Translate,
  config: AssistantConfig,
  draft: AssistantDraft | null,
  aiAccounts: readonly AiAccount[],
): Change[] {
  if (!draft) return [];
  const savedAccountId = config.account_id ?? "";
  const savedModel = config.default_model.trim();
  const nextAccountId = draft.accountId.trim();
  const nextModel = draft.defaultModel.trim();
  const changes: Change[] = [];
  if (nextAccountId !== savedAccountId || (config.source_kind === "infer" && nextAccountId !== "")) {
    changes.push({
      label: t("agt.assistant.accountLabel"),
      before: formatSavedAccountLabel(t, config, aiAccounts),
      after: formatAccountLabel(t, nextAccountId, aiAccounts),
    });
  }
  if (nextModel !== savedModel) {
    changes.push({
      label: t("agt.assistant.defaultModel"),
      before: formatModelLabel(t, savedModel),
      after: formatModelLabel(t, nextModel),
    });
  }
  return changes;
}

export function AssistantSection({ config, draft, resetSeq, aiAccounts, inferModels, onDraftChange }: SectionProps) {
  const t = useT();
  const idPrefix = useId();
  const enabledAccounts = aiAccounts.filter((a) => a.enabled && !a.drain);

  const savedAccountId = config.account_id ?? "";
  const savedDefaultModel = config.default_model.trim();
  const accountId = draft ? draft.accountId : savedAccountId;
  const defaultModel = draft ? draft.defaultModel : config.default_model;

  const [customModelState, setCustomModelState] = useState<{ seq: number; on: boolean }>({ seq: resetSeq, on: false });
  const customModelMode = customModelState.seq === resetSeq && customModelState.on;
  const setCustomModelMode = (on: boolean) => setCustomModelState({ seq: resetSeq, on });

  const [liveModelsState, setLiveModelsState] = useState<{ account: string; models: string[] }>({
    account: "",
    models: [],
  });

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

  const legacyInferConfig = config.source_kind === "infer" && !config.account_id && !draft;
  const staleSource = accountId !== "" && !selectedAccount;

  const updateDraft = (nextAccountId: string, nextDefaultModel: string) => {
    const cleanAcc = nextAccountId.trim();
    const cleanModel = nextDefaultModel.trim();
    const matchesSaved =
      cleanAcc === savedAccountId &&
      cleanModel === savedDefaultModel &&
      !(config.source_kind === "infer" && cleanAcc !== "");
    if (matchesSaved) {
      onDraftChange(null);
    } else {
      onDraftChange({ accountId: nextAccountId, defaultModel: nextDefaultModel });
    }
  };

  const handleAccountChange = (nextName: string) => {
    setCustomModelMode(false);
    updateDraft(nextName, "");
  };

  const handleModelSelectChange = (val: string) => {
    if (val === OTHER_MODEL_VALUE) {
      setCustomModelMode(true);
      return;
    }
    setCustomModelMode(false);
    updateDraft(accountId, val);
  };

  const handleCustomModelChange = (val: string) => {
    updateDraft(accountId, val);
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

  return (
    <Card title={t("agt.assistant.cardTitle")}>
      <div className="agt-stack">
        <p className="sub">{t("agt.assistant.cardSub")}</p>

        {legacyInferConfig && <div className="nt warn">{t("agt.assistant.warnLegacyInfer")}</div>}
        {!legacyInferConfig && staleSource && <div className="nt warn">{t("agt.assistant.warnDisabled")}</div>}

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
                      {formatAccountLabel(t, acc.name, aiAccounts)}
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
              />
            )}
            <span className="agt-meta">{t("agt.assistant.defaultModelHint")}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

const SHOWN = 2;

export function AssistantPlanFoot({ config, draft, aiAccounts, onReset, onApply }: FootProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState("");

  const changes = buildAssistantChanges(t, config, draft, aiAccounts);
  const n = changes.length;
  if (n === 0) return null;

  const enabledAccounts = aiAccounts.filter((a) => a.enabled && !a.drain);
  const targetAccountId = (draft?.accountId ?? config.account_id ?? "").trim();
  const targetAccount = enabledAccounts.find((a) => a.name === targetAccountId);
  const targetDefaultModel = (draft?.defaultModel ?? config.default_model).trim();

  const handleReset = () => {
    setOpen(false);
    setApplyError("");
    onReset();
    toast(t("rules.draftReset"));
  };

  const handleApply = async () => {
    if (!targetAccount) return;
    setApplyError("");
    setBusy(true);
    const prev = config;
    try {
      const saved = await onApply(
        {
          source_kind: "account",
          account_id: targetAccount.name,
          model_id: null,
          default_model: targetDefaultModel,
          workspace_root: prev.workspace_root || "",
          idle_timeout_sec: 600,
          plan_confirm_mode: "draft_confirm",
        },
        prev.version,
      );
      setOpen(false);
      onReset();
      toast(t("plan.applied", { n }), {
        label: t("common.undo"),
        secs: 8,
        run: () => {
          void onApply(
            {
              source_kind: prev.source_kind,
              account_id: prev.account_id,
              model_id: prev.model_id,
              default_model: prev.default_model,
              workspace_root: prev.workspace_root || "",
              idle_timeout_sec: prev.idle_timeout_sec || 600,
              plan_confirm_mode: prev.plan_confirm_mode,
            },
            saved.version,
          )
            .then(() => {
              toast(t("opt.undone"));
            })
            .catch((err: unknown) => {
              toast(err instanceof Error ? err.message : String(err));
            });
        },
      });
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="main-actions bk-foot card-foot">
      <span className="sub bk-foot-text">
        {t("rules.unapplied")}: <b>{n}</b>{" "}
        {`${t("rules.changesN", { n })} — ${changes
          .slice(0, SHOWN)
          .map((c) => c.label)
          .join(", ")}${n > SHOWN ? "…" : ""}`}
      </span>
      <span className="tfoot-gap" />
      <Button small onClick={handleReset}>
        {t("common.reset")}
      </Button>
      <Button
        small
        primary
        onClick={() => {
          setApplyError("");
          setOpen(true);
        }}
      >
        {t("card.showPlan", { n })}
      </Button>

      {open && (
        <Dialog
          wide
          title={t("plan.titleOf", { name: t("agt.assistant.cardTitle"), n })}
          onClose={() => setOpen(false)}
          foot={
            <>
              <Button className="blk-clear" disabled={busy} onClick={handleReset}>
                <Icon name="trash" /> {t("common.reset")}
              </Button>
              <Button onClick={() => setOpen(false)}>{t("common.back")}</Button>
              <Button primary busy={busy} disabled={!targetAccount} onClick={() => void handleApply()}>
                {t("plan.apply", { n })}
              </Button>
            </>
          }
        >
          <ChangeTable changes={changes} before={t("plan.was")} after={t("plan.will")} />
          {!targetAccount && (
            <div className="nt bk-warn" role="alert">
              <Icon name="triangle-alert" /> {t("agt.assistant.errNoSource")}
            </div>
          )}
          {applyError && (
            <div className="nt err" role="alert">
              {applyError}
            </div>
          )}
          {targetAccount && (
            <p className="sub" style={{ marginBlock: "10px 0" }}>
              {t("agt.assistant.planNote")}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
