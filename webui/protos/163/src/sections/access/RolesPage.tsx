import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { editedRoles } from "./changes";
import type { User } from "./model";
import { Card, ListPage } from "./Page";
import { activeHolders, isEmptyRole } from "./people";
import { RowMenu } from "./TreeMenu";
import { useCompare, useGo } from "./useGo";
import { useWords } from "./useWords";
import { startWizard } from "./wizardStore";

export function RolesPage() {
  const t = useT();
  const go = useGo();
  const words = useWords();
  const { state, server, today, isMine } = useAccess();
  const edited = editedRoles(server, state);
  return (
    <ListPage at="roles" actions={<RoleActions />}>
      {!state.roles.some((r) => !r.global.unr) && <div className="nt">{t("access.noRolesButAdmin")}</div>}
      <Card title={t("access.roles")}>
        <table className="acc-tbl">
          <thead>
            <tr>
              <th>{t("access.role")}</th>
              <th>{t("access.activeUsers")}</th>
              <th>{t("access.functions")}</th>
            </tr>
          </thead>
          <tbody>
            {state.roles.map((r) => (
              <RowMenu
                key={r.id}
                node={`role:${r.id}`}
                area={
                  <tr className="click" onClick={() => go(`role:${r.id}`)}>
                    <td>
                      <button type="button" className="lk">
                        {r.name}
                      </button>
                      {isMine(r.id) && (
                        <>
                          {" · "}
                          <span className="sub">{t("access.mineRole")}</span>
                        </>
                      )}
                      {edited.has(r.id) && <span className="acc-mod"> ●</span>}
                      <small className="acc-cmt">{r.comment}</small>
                    </td>
                    <td>
                      <Logins users={activeHolders(state, r.id, today)} />
                    </td>
                    <td className={isEmptyRole(r) || r.global.unr ? "acc-em" : ""}>{words.rights(r)}</td>
                  </tr>
                }
              />
            ))}
          </tbody>
        </table>
      </Card>
    </ListPage>
  );
}

function Logins({ users }: { users: readonly User[] }) {
  const t = useT();
  if (!users.length) return <span className="sub">{t("access.nobody")}</span>;
  const rest = users.length - 4;
  return (
    <>
      {users
        .slice(0, 4)
        .map((u) => u.login)
        .join(", ")}{" "}
      {rest > 0 && <span className="sub">{t("access.andMoreShort", { n: rest })}</span>}
    </>
  );
}

/** «Сравнить роли» и «Новая роль». */
export function RoleActions({ roleId }: { roleId?: string }) {
  const t = useT();
  const compare = useCompare();
  const { can } = useSystem();
  return (
    <>
      <Button small onClick={() => compare(roleId)}>
        {t("access.compare")}
      </Button>
      {can("applyAccess") && (
        <Button small primary onClick={() => startWizard("role")}>
          {t("access.newRole")}
        </Button>
      )}
    </>
  );
}
