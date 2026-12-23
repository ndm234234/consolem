import { useEffect, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { AiAccountDialog } from "./AiAccountDialog";
import { formatTimeHHMM, formatTokensShort } from "./format";
import type { AiAccount, AiAccountInput, AiAccountProbeResult, AiAccountState, InferModelOption } from "./types";

interface Props {
  accounts: readonly AiAccount[];
  availableInferModels?: readonly InferModelOption[];
  onCreate: (input: AiAccountInput) => Promise<AiAccount>;
  onUpdate: (name: string, patch: Partial<AiAccountInput>, version?: string) => Promise<AiAccount>;
  onDelete: (name: string) => Promise<void>;
  onProbe: (name: string) => Promise<AiAccountProbeResult>;
  onRefresh?: () => void;
}

const STATE_KEY: Readonly<Record<AiAccountState, MessageKey>> = {
  ready: "agt.ai.state.ready",
  busy: "agt.ai.state.busy",
  cooldown: "agt.ai.state.cooldown",
  drain: "agt.ai.state.drain",
  disabled: "agt.ai.state.disabled",
};

function stateKeyOf(state: string | undefined): MessageKey {
  if (state === "available") return "agt.ai.state.ready";
  return (STATE_KEY as Readonly<Record<string, MessageKey>>)[state ?? ""] ?? "agt.ai.state.ready";
}

function stateTone(state: string | undefined): string {
  if (state === "ready" || state === "available") return "ok";
  if (state === "busy") return "accent";
  if (state === "cooldown" || state === "drain") return "warn";
  return "";
}

function activeTokenLimit(acc: AiAccount): number {
  if (acc.quota_source === "monthly_limit" && acc.monthly_token_limit > 0) return acc.monthly_token_limit;
  if (acc.daily_token_limit > 0) return acc.daily_token_limit;
  if (acc.monthly_token_limit > 0) return acc.monthly_token_limit;
  return 0;
}

export function AiAccountsSection({
  accounts,
  availableInferModels = [],
  onCreate,
  onUpdate,
  onDelete,
  onProbe,
  onRefresh,
}: Props) {
  const t = useT();
  const [dialog, setDialog] = useState<{ open: boolean; editing: AiAccount | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<string | null>(null);
  const [probing, setProbing] = useState<string | null>(null);
  const [probeBanner, setProbeBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 30_000);
    return () => globalThis.clearInterval(timer);
  }, []);

  const handleProbe = async (name: string) => {
    setProbing(name);
    setProbeBanner(null);
    try {
      const res = await onProbe(name);
      setProbeBanner({
        ok: res.ok,
        text: t(res.ok ? "agt.ai.probeOk" : "agt.ai.probeFail", {
          name,
          ms: res.latency_ms,
          msg: res.message,
        }),
      });
    } finally {
      setProbing(null);
    }
  };

  const formatUsageText = (tokens: number, turns: number): string => {
    if (tokens > 0 && turns > 0) {
      return t("agt.ai.usageTokensTurns", { tokens: formatTokensShort(tokens), turns });
    }
    if (tokens > 0) return t("agt.ai.usageTokensOnly", { tokens: formatTokensShort(tokens) });
    return t("agt.ai.usageTurnsOnly", { turns });
  };

  return (
    <Card
      title={t("agt.ai.cardTitle")}
      actions={
        <Button small primary onClick={() => setDialog({ open: true, editing: null })}>
          <Icon name="plus" size={14} /> {t("agt.ai.add")}
        </Button>
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.ai.cardSub")}</p>
        {probeBanner && (
          <div className={`nt ${probeBanner.ok ? "ok" : "err"}`} role="status">
            {probeBanner.text}
          </div>
        )}

        {accounts.length === 0 ? (
          <p className="sub">{t("agt.ai.empty")}</p>
        ) : (
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.ai.colName")}</th>
                  <th>{t("agt.ai.colProvider")}</th>
                  <th>{t("agt.ai.colKind")}</th>
                  <th>{t("agt.ai.colStatus")}</th>
                  <th>{t("agt.ai.colQuota")}</th>
                  <th>{t("agt.ai.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => {
                  const usageTokens = acc.usage?.tokens ?? 0;
                  const usageTurns = acc.usage?.turns ?? 0;
                  const hasUsage = usageTokens > 0 || usageTurns > 0;
                  const tokenLimit = activeTokenLimit(acc);
                  const cooldownUntil = acc.cooldown_until ?? 0;
                  const cooldownActive = acc.state === "cooldown" && cooldownUntil > nowSec;
                  const fallbackLabel =
                    acc.kind === "infer"
                      ? t("agt.ai.quotaLocal")
                      : acc.kind === "oauth_cli"
                        ? t("agt.ai.quotaSubscription")
                        : t("agt.ai.quotaUnlimited");

                  let quotaPrimary: string;
                  const quotaMeta: string[] = [];

                  if (acc.quota_remaining >= 0) {
                    quotaPrimary = t("agt.ai.quotaPct", { pct: Math.round(acc.quota_remaining * 100) });
                    if (usageTokens > 0 && tokenLimit > 0) {
                      quotaMeta.push(
                        t("agt.ai.usageOfLimit", {
                          used: formatTokensShort(usageTokens),
                          limit: formatTokensShort(tokenLimit),
                        }),
                      );
                    } else if (hasUsage) {
                      quotaMeta.push(formatUsageText(usageTokens, usageTurns));
                    }
                    if (cooldownActive) {
                      quotaMeta.push(t("agt.ai.cooldownUntil", { time: formatTimeHHMM(cooldownUntil) }));
                    }
                  } else if (cooldownActive) {
                    quotaPrimary = t("agt.ai.cooldownUntil", { time: formatTimeHHMM(cooldownUntil) });
                    if (hasUsage) quotaMeta.push(formatUsageText(usageTokens, usageTurns));
                    quotaMeta.push(fallbackLabel);
                  } else if (hasUsage) {
                    quotaPrimary = formatUsageText(usageTokens, usageTurns);
                    quotaMeta.push(fallbackLabel);
                  } else {
                    quotaPrimary = fallbackLabel;
                  }

                  return (
                    <tr key={acc.name}>
                      <td>
                        <div>
                          <strong>{acc.name}</strong>
                        </div>
                        {acc.default_model && <div className="agt-meta">{acc.default_model}</div>}
                      </td>
                      <td>{t(`agt.ai.vendor.${acc.vendor}`)}</td>
                      <td>
                        {acc.kind === "infer" ? (
                          <>
                            <div>
                              <span className="agt-badge accent">{t("agt.ai.badgeInfer")}</span>
                            </div>
                            <div className="agt-row agt-account-meta">
                              {acc.infer_model_id && (
                                <span className="agt-meta agt-mono" title={t("agt.ai.fieldInferModel")}>
                                  {acc.infer_model_id}
                                </span>
                              )}
                              <span className="agt-meta" title={t("agt.ai.fieldServer")}>
                                {acc.infer_model_id ? "· " : ""}
                                {acc.server || t("agt.ai.serverAnyShort")}
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>{t(`agt.ai.kind.${acc.kind}`)}</div>
                            <div className="agt-row agt-account-meta">
                              {acc.auth_method === "key" ? (
                                <span className="agt-meta">
                                  {acc.has_secret ? t("agt.ai.authBadge.keySet") : t("agt.ai.authBadge.keyEmpty")}
                                </span>
                              ) : (
                                <span className={`agt-badge${acc.has_profile_bundle ? " ok" : ""}`}>
                                  {acc.has_profile_bundle
                                    ? t("agt.ai.authBadge.profileSaved")
                                    : t("agt.ai.authBadge.profileMissing")}
                                </span>
                              )}
                              <span className="agt-meta" title={t("agt.ai.fieldServer")}>
                                {acc.server || t("agt.ai.serverAnyShort")}
                              </span>
                              {acc.worker_labels.length > 0 && (
                                <span className="agt-meta" title={t("agt.ai.fieldWorkerLabels")}>
                                  · {acc.worker_labels.join(", ")}
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </td>
                      <td>
                        <span className={`agt-badge ${stateTone(acc.state)}`.trim()}>{t(stateKeyOf(acc.state))}</span>
                        <div className="agt-meta">{t("agt.ai.inFlight", { n: acc.in_flight })}</div>
                      </td>
                      <td>
                        <div>{quotaPrimary}</div>
                        {quotaMeta.map((line) => (
                          <div key={line} className="agt-meta">
                            {line}
                          </div>
                        ))}
                        {acc.last_error && <div className="agt-meta">{acc.last_error}</div>}
                      </td>
                      <td>
                        <div className="agt-actions-cell">
                          <Button small busy={probing === acc.name} onClick={() => void handleProbe(acc.name)}>
                            {t("agt.ai.actionProbe")}
                          </Button>
                          <Button small onClick={() => setDialog({ open: true, editing: acc })}>
                            {t("agt.ai.actionEdit")}
                          </Button>
                          <Button small onClick={() => void onUpdate(acc.name, { enabled: !acc.enabled }, acc.version)}>
                            {acc.enabled ? t("agt.ai.actionDisable") : t("agt.ai.actionEnable")}
                          </Button>
                          <Button small danger onClick={() => setDeleting(acc.name)}>
                            {t("agt.ai.actionDelete")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog.open && (
        <AiAccountDialog
          editing={dialog.editing}
          availableInferModels={availableInferModels}
          onClose={() => setDialog({ open: false, editing: null })}
          onSubmit={async (input, isNew, version) => {
            if (isNew) return onCreate(input);
            return onUpdate(input.name, input, version);
          }}
          {...(onRefresh ? { onCliLoginDone: onRefresh } : {})}
        />
      )}

      {deleting !== null && (
        <Confirm
          title={t("agt.ai.actionDelete")}
          action={t("agt.ai.actionDelete")}
          safe
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            void onDelete(target);
          }}
        >
          {t("agt.ai.deleteConfirm", { name: deleting })}
        </Confirm>
      )}
    </Card>
  );
}
