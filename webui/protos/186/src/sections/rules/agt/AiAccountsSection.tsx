import { useEffect, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import type { MessageKey } from "../../../core/i18n/languages";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { useNames } from "../../../form/RefField";
import { Card } from "../parts";
import { AiAccountDialog } from "./AiAccountDialog";
import { DeleteItem } from "./DeleteItem";
import { isKnownVendor } from "./modelCatalog";
import { useBusy } from "./useBusy";
import { useDeletions } from "../../../core/deletion/deletion";
import { useTill } from "../idle";
import { formatTokensShort } from "./format";
import type { AiAccount, AiAccountInput, AiAccountState } from "./types";
import type { CheckResult, Rights } from "./units";

interface Props {
  accounts: readonly AiAccount[];
  /** Почему список не прочитан */
  unread: unknown;
  canCreate: boolean;
  rights: (uid: string) => Rights;
  onCreate: (input: AiAccountInput) => Promise<void>;
  onUpdate: (account: AiAccount, patch: Partial<AiAccountInput>) => Promise<void>;
  onToggle: (account: AiAccount) => Promise<void>;
  onDelete: (uid: string, name: string) => Promise<void>;
  onProbe: (uid: string) => Promise<CheckResult>;
}

const STATE_KEY: Readonly<Record<AiAccountState, MessageKey>> = {
  ready: "agt.ai.state.ready",
  busy: "agt.ai.state.busy",
  cooldown: "agt.ai.state.cooldown",
  drain: "agt.ai.state.drain",
  disabled: "agt.ai.state.disabled",
  auth_error: "agt.ai.state.authError",
};

function stateKeyOf(state: string | undefined): MessageKey {
  if (state === "available") return "agt.ai.state.ready";
  return (STATE_KEY as Readonly<Record<string, MessageKey>>)[state ?? ""] ?? "agt.ai.state.ready";
}

function stateTone(state: string | undefined): string {
  if (state === "ready" || state === "available") return "ok";
  if (state === "busy") return "accent";
  if (state === "cooldown" || state === "drain") return "warn";
  if (state === "auth_error") return "err";
  return "";
}

function activeTokenLimit(acc: AiAccount): number {
  if (acc.quota_source === "monthly_limit" && acc.monthly_token_limit > 0) return acc.monthly_token_limit;
  if (acc.daily_token_limit > 0) return acc.daily_token_limit;
  if (acc.monthly_token_limit > 0) return acc.monthly_token_limit;
  return 0;
}

export function AiAccountsSection(props: Props) {
  const { accounts, unread, canCreate, rights, onCreate, onUpdate, onToggle, onDelete, onProbe } = props;
  const t = useT();
  const toggling = useBusy();
  const leaving = useDeletions().flatMap((d) => d.ids);
  const problemText = useProblemText();
  const till = useTill();
  const [dialog, setDialog] = useState<{ open: boolean; editing: AiAccount | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<AiAccount | null>(null);
  const servers = useNames(accounts.map((a) => a.server).filter(Boolean));
  const [probing, setProbing] = useState<string | null>(null);
  const [probeBanner, setProbeBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 30_000);
    return () => globalThis.clearInterval(timer);
  }, []);

  const handleProbe = async ({ uid, name }: AiAccount) => {
    setProbing(uid);
    setProbeBanner(null);
    try {
      const res = await onProbe(uid);
      setProbeBanner({
        ok: res.ok,
        text: t(res.ok ? "agt.ai.probeOk" : "agt.ai.probeFail", {
          name,
          ms: res.latencyMs ?? 0,
          msg: res.error ?? "",
        }),
      });
    } catch (e) {
      setProbeBanner({ ok: false, text: problemText(e) });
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
        canCreate && (
          <Button small primary onClick={() => setDialog({ open: true, editing: null })}>
            <Icon name="plus" size={14} /> {t("agt.ai.add")}
          </Button>
        )
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.ai.cardSub")}</p>
        {probeBanner && (
          <div className={`nt ${probeBanner.ok ? "ok" : "err"}`} role="status">
            {probeBanner.text}
          </div>
        )}

        {unread !== null && (
          <div className="nt err" role="alert">
            {t("agt.settings.unread", { reason: problemText(unread) })}
          </div>
        )}
        {unread !== null ? null : accounts.length === 0 ? (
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
                  const usageTokens = acc.usage.tokens;
                  const usageTurns = acc.usage.turns;
                  const hasUsage = usageTokens > 0 || usageTurns > 0;
                  const tokenLimit = activeTokenLimit(acc);
                  const cooldownUntil = acc.cooldown_until;
                  const cooldownActive = acc.state === "cooldown" && cooldownUntil > nowSec;
                  const fallbackLabel =
                    acc.kind === "oauth_cli" ? t("agt.ai.quotaSubscription") : t("agt.ai.quotaUnlimited");

                  const may = rights(acc.uid);
                  const gone = leaving.includes(acc.uid);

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
                      quotaMeta.push(
                        t("agt.ai.cooldownUntil", { time: till(new Date(cooldownUntil * 1000).toISOString()) }),
                      );
                    }
                  } else if (cooldownActive) {
                    quotaPrimary = t("agt.ai.cooldownUntil", {
                      time: till(new Date(cooldownUntil * 1000).toISOString()),
                    });
                    if (hasUsage) quotaMeta.push(formatUsageText(usageTokens, usageTurns));
                    quotaMeta.push(fallbackLabel);
                  } else if (hasUsage) {
                    quotaPrimary = formatUsageText(usageTokens, usageTurns);
                    quotaMeta.push(fallbackLabel);
                  } else {
                    quotaPrimary = fallbackLabel;
                  }

                  return (
                    <tr key={acc.uid}>
                      <td>
                        <div>
                          <strong>{acc.name}</strong>
                        </div>
                        {acc.default_model && <div className="agt-meta">{acc.default_model}</div>}
                      </td>
                      <td>{isKnownVendor(acc.vendor) ? t(`agt.ai.vendor.${acc.vendor}`) : acc.vendor}</td>
                      <td>
                        <div>{t(`agt.ai.kind.${acc.kind}`)}</div>
                        <div className="agt-meta">
                          {acc.auth_method === "password"
                            ? acc.has_password
                              ? t("agt.ai.authBadge.passwordSet", { user: acc.auth_username || "—" })
                              : t("agt.ai.authBadge.passwordEmpty")
                            : acc.auth_method === "key"
                              ? acc.has_secret
                                ? t("agt.ai.authBadge.keySet")
                                : t("agt.ai.authBadge.keyEmpty")
                              : t("agt.ai.authBadge.profile")}
                          {" · "}
                          <span title={t("agt.ai.fieldServer")}>
                            {acc.server ? (servers.get(acc.server) ?? acc.server) : t("agt.ai.serverAnyShort")}
                          </span>
                        </div>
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
                          {may.act("check") && (
                            <Button
                              small
                              disabled={gone}
                              busy={probing === acc.uid}
                              onClick={() => void handleProbe(acc)}
                            >
                              {t("agt.ai.actionProbe")}
                            </Button>
                          )}
                          {may.edit && (
                            <Button small disabled={gone} onClick={() => setDialog({ open: true, editing: acc })}>
                              {t("agt.ai.actionEdit")}
                            </Button>
                          )}
                          {may.edit && (
                            <Button
                              small
                              disabled={gone}
                              busy={toggling.busy(acc.uid)}
                              onClick={() => void toggling.run(acc.uid, () => onToggle(acc))}
                            >
                              {acc.enabled ? t("agt.ai.actionDisable") : t("agt.ai.actionEnable")}
                            </Button>
                          )}
                          {may.remove && (
                            <Button small danger disabled={gone} onClick={() => setDeleting(acc)}>
                              {t("agt.ai.actionDelete")}
                            </Button>
                          )}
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
          onClose={() => setDialog({ open: false, editing: null })}
          onCreate={onCreate}
          onUpdate={onUpdate}
        />
      )}

      {deleting !== null && (
        <DeleteItem
          title={t("agt.ai.deleteTitle")}
          item={deleting}
          onDelete={onDelete}
          onClose={() => setDeleting(null)}
        >
          {t("agt.ai.deleteConfirm", { name: deleting.name })}
        </DeleteItem>
      )}
    </Card>
  );
}
