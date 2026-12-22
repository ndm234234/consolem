import { useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { MailAccountDialog } from "./MailAccountDialog";
import type { MailAccount, MailAccountInput, MailProvider, MailTestResult } from "./types";

interface Props {
  accounts: readonly MailAccount[];
  onCreate: (input: MailAccountInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<MailAccountInput>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onTest: (id: string) => Promise<MailTestResult>;
  onRefresh: () => void;
}

const PROVIDER_KEY: Readonly<Record<MailProvider, MessageKey>> = {
  microsoft: "agt.mail.provider.microsoft",
  yandex: "agt.mail.provider.yandex",
  gmail: "agt.mail.provider.gmail",
  imap: "agt.mail.provider.imap",
};

function stateMeta(acc: MailAccount): { tone: string; key: MessageKey } {
  if (!acc.enabled || acc.state === "disabled") return { tone: "", key: "agt.mail.state.disabled" };
  if (acc.state === "error") return { tone: "err", key: "agt.mail.state.error" };
  return { tone: "ok", key: "agt.mail.state.available" };
}

function authStatusMeta(acc: MailAccount): { configured: boolean; key: MessageKey } {
  if (acc.auth_mode === "xoauth2") {
    if (!acc.has_refresh_token) return { configured: false, key: "agt.mail.authStatus.unconfigured" };
    if (acc.provider === "microsoft") return { configured: true, key: "agt.mail.authStatus.msGraphSet" };
    if (acc.provider === "gmail") return { configured: true, key: "agt.mail.authStatus.gmailApiSet" };
    return { configured: true, key: "agt.mail.authStatus.oauthSet" };
  }
  return acc.has_password
    ? { configured: true, key: "agt.mail.authStatus.loginSet" }
    : { configured: false, key: "agt.mail.authStatus.unconfigured" };
}

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    const msg = typeof e.problem?.message === "string" ? e.problem.message.trim() : "";
    if (msg) return msg;
    if (e.problem?.code) return `${e.status} ${e.problem.code}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export function MailAccountsSection({ accounts, onCreate, onUpdate, onDelete, onTest, onRefresh }: Props) {
  const t = useT();
  const [dialog, setDialog] = useState<{ open: boolean; editing: MailAccount | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<MailAccount | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTest = async (acc: MailAccount) => {
    setTesting(acc.id);
    setTestBanner(null);
    try {
      const res = await onTest(acc.id);
      setTestBanner({
        ok: res.ok,
        text: res.ok
          ? t("agt.mail.testOk", { name: acc.name, folder: res.folder || acc.default_folder || "INBOX" })
          : t("agt.mail.testFail", { name: acc.name, error: res.error || t("agt.common.none") }),
      });
    } catch (e) {
      setTestBanner({
        ok: false,
        text: t("agt.mail.testFail", { name: acc.name, error: formatError(e) }),
      });
    } finally {
      setTesting(null);
    }
  };

  const handleDelete = async (acc: MailAccount) => {
    setDeleting(null);
    try {
      await onDelete(acc.id);
    } catch (e) {
      setTestBanner({ ok: false, text: formatError(e) });
    }
  };

  return (
    <Card
      title={t("agt.mail.cardTitle")}
      actions={
        <Button small primary onClick={() => setDialog({ open: true, editing: null })}>
          <Icon name="plus" size={14} /> {t("agt.mail.add")}
        </Button>
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.mail.cardSub")}</p>
        <div className="agt-security-banner" role="note">
          <Icon name="shield-check" size={18} />
          <span>{t("agt.mail.securityNote")}</span>
        </div>

        {testBanner && (
          <div className={`nt ${testBanner.ok ? "ok" : "err"}`} role="status">
            {testBanner.text}
          </div>
        )}

        {accounts.length === 0 ? (
          <p className="sub">{t("agt.mail.empty")}</p>
        ) : (
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.mail.colName")}</th>
                  <th>{t("agt.mail.colProvider")}</th>
                  <th>{t("agt.mail.colServer")}</th>
                  <th>{t("agt.mail.colAuth")}</th>
                  <th>{t("agt.mail.colState")}</th>
                  <th>{t("agt.mail.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => {
                  const st = stateMeta(acc);
                  const auth = authStatusMeta(acc);
                  return (
                    <tr key={acc.id}>
                      <td>
                        <div>
                          <strong>{acc.name}</strong>
                        </div>
                        <div className="agt-meta agt-mono">{acc.id}</div>
                      </td>
                      <td>
                        <span className="agt-badge accent">{t(PROVIDER_KEY[acc.provider])}</span>
                      </td>
                      <td>
                        <div>{acc.login || t("agt.common.none")}</div>
                        <div className="agt-meta agt-mono">
                          {acc.imap_host || t("agt.common.none")}
                          {acc.default_folder ? ` · ${t("agt.mail.folderMeta", { folder: acc.default_folder })}` : ""}
                        </div>
                      </td>
                      <td>
                        <span className={`agt-badge ${auth.configured ? "ok" : "warn"}`}>{t(auth.key)}</span>
                      </td>
                      <td>
                        <span className={`agt-badge ${st.tone}`.trim()}>{t(st.key)}</span>
                        {acc.last_error && <div className="agt-meta">{acc.last_error}</div>}
                      </td>
                      <td>
                        <div className="agt-actions-cell">
                          <Button small busy={testing === acc.id} onClick={() => void handleTest(acc)}>
                            {t("agt.mail.actionTest")}
                          </Button>
                          <Button small onClick={() => setDialog({ open: true, editing: acc })}>
                            {t("agt.mail.actionEdit")}
                          </Button>
                          <Button small danger onClick={() => setDeleting(acc)}>
                            {t("agt.mail.actionDelete")}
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
        <MailAccountDialog
          editing={dialog.editing}
          onClose={() => setDialog({ open: false, editing: null })}
          onDeviceSaved={onRefresh}
          onSubmit={async (input, isNew) => {
            if (isNew) await onCreate(input);
            else if (dialog.editing) await onUpdate(dialog.editing.id, input);
          }}
        />
      )}

      {deleting !== null && (
        <Confirm
          title={t("agt.mail.actionDelete")}
          action={t("agt.mail.actionDelete")}
          safe
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void handleDelete(deleting);
          }}
        >
          {t("agt.mail.deleteConfirm", { name: deleting.name })}
        </Confirm>
      )}
    </Card>
  );
}
