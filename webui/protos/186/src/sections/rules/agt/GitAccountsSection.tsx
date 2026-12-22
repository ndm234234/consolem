import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { GitAccountDialog } from "./GitAccountDialog";
import type { GitAccount, GitAccountInput } from "./types";
import type { CheckResult } from "./units";

interface Props {
  accounts: readonly GitAccount[];
  onCreate: (input: GitAccountInput) => Promise<void>;
  onUpdate: (account: GitAccount, patch: Partial<GitAccountInput>) => Promise<void>;
  onDelete: (item: GitAccount) => Promise<void>;
  onTest: (uid: string, repo?: string) => Promise<CheckResult>;
}

export function GitAccountsSection({ accounts, onCreate, onUpdate, onDelete, onTest }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const [dialog, setDialog] = useState<{ open: boolean; editing: GitAccount | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<GitAccount | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTest = async (acc: GitAccount) => {
    setTesting(acc.uid);
    setTestBanner(null);
    try {
      const res = await onTest(acc.uid, acc.scope_repos[0]);
      setTestBanner({
        ok: res.ok,
        text: t(res.ok ? "agt.git.testOk" : "agt.git.testFail", {
          name: acc.name,
          repo: acc.scope_repos[0] ?? t("agt.common.none"),
          ms: res.latencyMs ?? 0,
          msg: res.error ?? "",
        }),
      });
    } catch (e) {
      setTestBanner({ ok: false, text: problemText(e) });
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
                  <th>{t("agt.git.colScope")}</th>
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
                    <tr key={acc.uid}>
                      <td>
                        <div>
                          <strong>{acc.name}</strong>
                        </div>
                      </td>
                      <td>
                        <div>{acc.host}</div>
                        <div className="agt-meta">{`${t(`agt.git.kind.${acc.auth_kind}`)} · ${acc.username}`}</div>
                      </td>
                      <td>
                        {acc.scope_repos.map((r) => (
                          <div key={r} className="agt-mono">
                            {r}
                          </div>
                        ))}
                      </td>
                      <td>{t(`agt.git.access.${acc.access_level}`)}</td>
                      <td>
                        <span className={`agt-badge ${badgeTone}`.trim()}>{badgeText}</span>
                        {acc.last_error && <div className="agt-meta">{acc.last_error}</div>}
                      </td>
                      <td>
                        <div className="agt-actions-cell">
                          <Button small busy={testing === acc.uid} onClick={() => void handleTest(acc)}>
                            {t("agt.git.actionTest")}
                          </Button>
                          <Button small onClick={() => setDialog({ open: true, editing: acc })}>
                            {t("agt.git.actionEdit")}
                          </Button>
                          <Button small danger onClick={() => setDeleting(acc)}>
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
          onSubmit={(input, editing) => (editing ? onUpdate(editing, input) : onCreate(input))}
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
          {t("agt.git.deleteConfirm", { name: deleting.name })}
        </Confirm>
      )}
    </Card>
  );
}
