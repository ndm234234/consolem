import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { GitAccountDialog } from "./GitAccountDialog";
import type { GitAccount, GitAccountInput, GitAccountTestResult } from "./types";

interface Props {
  accounts: readonly GitAccount[];
  onCreate: (input: GitAccountInput) => Promise<void>;
  onUpdate: (name: string, patch: Partial<GitAccountInput>, version?: string) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
  onTest: (name: string, repo?: string) => Promise<GitAccountTestResult>;
}

export function GitAccountsSection({ accounts, onCreate, onUpdate, onDelete, onTest }: Props) {
  const t = useT();
  const [dialog, setDialog] = useState<{ open: boolean; editing: GitAccount | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTest = async (acc: GitAccount) => {
    setTesting(acc.name);
    setTestBanner(null);
    try {
      const res = await onTest(acc.name, acc.scope_repos[0]);
      setTestBanner({
        ok: res.ok,
        text: t(res.ok ? "agt.git.testOk" : "agt.git.testFail", {
          name: acc.name,
          repo: res.repo || t("agt.common.none"),
          ms: res.latency_ms,
          msg: res.message,
        }),
      });
    } finally {
      setTesting(null);
    }
  };

  return (
    <Card
      title={t("agt.git.cardTitle")}
      actions={
        <Button small primary onClick={() => setDialog({ open: true, editing: null })}>
          <Icon name="plus" size={14} /> {t("agt.git.add")}
        </Button>
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.git.cardSub")}</p>
        <div className="agt-security-banner" role="note">
          <Icon name="shield-check" size={18} />
          <span>{t("agt.git.securityNote")}</span>
        </div>

        {testBanner && (
          <div className={`nt ${testBanner.ok ? "ok" : "err"}`} role="status">
            {testBanner.text}
          </div>
        )}

        {accounts.length === 0 ? (
          <p className="sub">{t("agt.git.empty")}</p>
        ) : (
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.git.colName")}</th>
                  <th>{t("agt.git.colHost")}</th>
                  <th>{t("agt.git.colProto")}</th>
                  <th>{t("agt.git.colScope")}</th>
                  <th>{t("agt.git.colWorkspace")}</th>
                  <th>{t("agt.git.colAccess")}</th>
                  <th>{t("agt.git.colStatus")}</th>
                  <th>{t("agt.git.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => {
                  const badgeTone = !acc.enabled
                    ? ""
                    : acc.last_probe_ok === true
                      ? "ok"
                      : acc.last_probe_ok === false
                        ? "err"
                        : "warn";
                  const badgeText = !acc.enabled
                    ? t("agt.git.statusDisabled")
                    : acc.last_probe_ok === true
                      ? t("agt.git.statusOk")
                      : acc.last_probe_ok === false
                        ? t("agt.git.statusFail")
                        : t("agt.git.statusNone");
                  return (
                    <tr key={acc.name}>
                      <td>
                        <div>
                          <strong>{acc.display_name || acc.name}</strong>
                        </div>
                        <div className="agt-meta">{acc.name}</div>
                      </td>
                      <td>
                        <div>{acc.host}</div>
                        <div className="agt-meta">{acc.username}</div>
                      </td>
                      <td>
                        <div>{`${acc.protocol.toUpperCase()} · ${t(`agt.git.kind.${acc.auth_kind}`)}`}</div>
                        {acc.fingerprint && <div className="agt-meta agt-mono">{acc.fingerprint}</div>}
                      </td>
                      <td>
                        {acc.scope_repos.map((r) => (
                          <div key={r} className="agt-mono">
                            {r}
                          </div>
                        ))}
                      </td>
                      <td>
                        {acc.workspace_dir ? (
                          <span className="agt-mono">{acc.workspace_dir}</span>
                        ) : (
                          <span className="agt-meta">{t("agt.common.none")}</span>
                        )}
                      </td>
                      <td>{t(`agt.git.access.${acc.access_level}`)}</td>
                      <td>
                        <span className={`agt-badge ${badgeTone}`.trim()}>{badgeText}</span>
                        {acc.last_error && <div className="agt-meta">{acc.last_error}</div>}
                      </td>
                      <td>
                        <div className="agt-actions-cell">
                          <Button small busy={testing === acc.name} onClick={() => void handleTest(acc)}>
                            {t("agt.git.actionTest")}
                          </Button>
                          <Button small onClick={() => setDialog({ open: true, editing: acc })}>
                            {t("agt.git.actionEdit")}
                          </Button>
                          <Button small danger onClick={() => setDeleting(acc.name)}>
                            {t("agt.git.actionDelete")}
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
        <GitAccountDialog
          editing={dialog.editing}
          onClose={() => setDialog({ open: false, editing: null })}
          onSubmit={async (input, isNew, version) => {
            if (isNew) await onCreate(input);
            else await onUpdate(input.name, input, version);
          }}
        />
      )}

      {deleting !== null && (
        <Confirm
          title={t("agt.git.actionDelete")}
          action={t("agt.git.actionDelete")}
          safe
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            void onDelete(target);
          }}
        >
          {t("agt.git.deleteConfirm", { name: deleting })}
        </Confirm>
      )}
    </Card>
  );
}
