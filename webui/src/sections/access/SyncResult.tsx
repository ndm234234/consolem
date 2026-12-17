import type { CatalogSyncChange, CatalogSyncResult } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { List } from "./List";
import { userOf, type Catalog } from "./model";
import { useAccess } from "./AccessProvider";
import { ReadErrors } from "./ReadErrors";
import { useGo } from "./useGo";
import { useMoment } from "./useWords";

const COUNTS = ["added", "updated", "removed", "kept", "skipped"] as const;
/** «Добавлено 3, удалено 2»: только то, что было. */
export function useResultText() {
  const t = useT();
  return (r: CatalogSyncResult) => {
    if (r.outcome === "stopped") return t("ldap.result.stopped");
    if (r.outcome === "failed") return t("ldap.result.failed");
    const list = COUNTS.filter((key) => r[key] > 0).map((key) => t(`ldap.result.${key}`, { n: r[key] }));
    return list.length ? list.join(", ") : t("ldap.result.none");
  };
}

/** Итог последней синхронизации: кого она добавила, удалила, оставила и пропустила. */
export function SyncResultDialog({
  catalog,
  result,
  onClose,
}: {
  catalog: Catalog;
  result: CatalogSyncResult;
  onClose: () => void;
}) {
  const t = useT();
  const go = useGo();
  const moment = useMoment();
  const text = useResultText();
  const { state } = useAccess();
  const all = COUNTS.reduce((n, key) => n + result[key], 0);
  const why = ({ change, reason }: CatalogSyncChange) =>
    change === "kept" && reason ? t(`ldap.kept.${reason}`) : t(`ldap.result.why.${change}`);
  return (
    <Dialog
      wide
      title={t("ldap.result.title", { name: catalog.name })}
      onClose={onClose}
      foot={
        <Button primary onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      <p className="sub">{moment(result.at)}</p>
      <p>{text(result)}</p>
      {result.outcome === "failed" && !result.errors.length && <div className="nt err">{t("ldap.read.empty")}</div>}
      <ReadErrors errors={result.errors} />
      {result.changes.length > 0 && (
        <List
          name={`acc:syncResult:${catalog.id}`}
          items={result.changes}
          text={(x) => [x.login, x.name]}
          placeholder={t("ldap.result.find")}
          empty=""
          unit="access.unit.users"
          head={() => (
            <tr>
              <th>{t("ldap.result.what")}</th>
              <th>{t("access.login")}</th>
              <th>{t("access.name")}</th>
              <th>{t("ldap.result.why")}</th>
            </tr>
          )}
          row={(x) => {
            // У пропущенного сервер называет только логин: человека с ним находим сами
            const same = x.change === "skipped" ? state.users.find((u) => u.login === x.login) : undefined;
            const id = x.userId ?? same?.id;
            return (
              <tr key={`${x.change}:${x.login}`}>
                <td>{t(`ldap.result.one.${x.change}`)}</td>
                <td>
                  {id && userOf(state, id) ? (
                    <button
                      type="button"
                      className="lk"
                      onClick={() => {
                        onClose();
                        go(`user:${id}`, "account");
                      }}
                    >
                      {x.login}
                    </button>
                  ) : (
                    x.login
                  )}
                </td>
                <td>{x.name}</td>
                <td className="sub">{why(x)}</td>
              </tr>
            );
          }}
          extra={
            all > result.changes.length && (
              <p className="sub">{t("ldap.result.cut", { n: result.changes.length, all })}</p>
            )
          }
        />
      )}
    </Dialog>
  );
}
