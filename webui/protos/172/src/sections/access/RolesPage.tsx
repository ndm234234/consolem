import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { editedRoles } from "./changes";
import { DeleteRoles, useKeepReason } from "./Delete";
import { roleOf, type AccessRole, type User } from "./model";
import { useRoleSync } from "./RoleSync";
import { Card, ListPage } from "./Page";
import { activeHolders, isEmptyRole } from "./people";
import { PickAll, PickBar, PickCell, useSelection, type Selection } from "./Picks";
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
  const write = useSystem().can("applyAccess");
  const reasonOf = useKeepReason();
  const selection = useSelection(state.roles.filter((r) => reasonOf(r) === null));
  return (
    <ListPage at="roles" actions={<RoleActions />}>
      {!state.roles.some((r) => !r.global.unr) && <div className="nt">{t("access.noRolesButAdmin")}</div>}
      <Card title={t("access.roles")}>
        {write && <RolesBar roles={state.roles} selection={selection} />}
        <table className="acc-tbl">
          <thead>
            <tr>
              {write && <PickAll title="access.role.pickAll" page={state.roles} selection={selection} />}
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
                  <tr className={selection.ids.has(r.id) ? "click sel" : "click"} onClick={() => go(`role:${r.id}`)}>
                    {write && (
                      <PickCell
                        id={r.id}
                        label={t("access.role.pick", { name: r.name })}
                        selection={selection}
                        off={reasonOf(r) ?? undefined}
                      />
                    )}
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

/** Действия над выбранными ролями. */
function RolesBar({ roles, selection }: { roles: readonly AccessRole[]; selection: Selection }) {
  const t = useT();
  const [deleting, setDeleting] = useState(false);
  const picked = roles.filter((r) => selection.ids.has(r.id));
  return (
    <>
      <PickBar found={roles} all="access.role.pickAllN" selection={selection}>
        <Button small danger disabled={!picked.length} onClick={() => setDeleting(true)}>
          {t("access.role.deletePicked")}
        </Button>
      </PickBar>
      {deleting && picked.length > 0 && <DeleteRoles roles={picked} onClose={() => setDeleting(false)} />}
    </>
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
  const { state } = useAccess();
  const role = roleId === undefined ? undefined : roleOf(state, roleId);
  return (
    <>
      {role && <SyncRole role={role} />}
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

function SyncRole({ role }: { role: AccessRole }) {
  const sync = useRoleSync(role);
  if (!sync.can) return null;
  return (
    <>
      <Button small disabled={!!sync.off} data-tip={sync.off} onClick={sync.start}>
        {sync.label}
      </Button>
      {sync.window}
    </>
  );
}
