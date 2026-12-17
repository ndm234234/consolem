import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { saveCsv } from "../../ui/csv";
import { fileName, usersCsv } from "./csv";
import { addMembers, removeMembers } from "./edits";
import { List } from "./List";
import { catalogOf, groupOf, roleOf, userOf, type User, type UserGroup } from "./model";
import { Card } from "./Page";
import { allRoleIds } from "./people";
import { PickUsersDialog } from "./PickUsers";
import { SyncButton, useSyncAgo } from "./SyncState";
import { LdapChip, NodeLink, rowClass, UserState } from "./UserParts";
import { PickAll, PickBar, PickOne, useSelection } from "./Picks";
import { useWords } from "./useWords";
import { until } from "./words";

/** Группа, «Состав». Состав группы каталога ведёт каталог: здесь его только читают. */
export function GroupMembers({ group }: { group: UserGroup }) {
  const t = useT();
  const { can } = useSystem();
  const { state, server, today, myId, change } = useAccess();
  const [adding, setAdding] = useState(false);
  const { source } = group;
  const people = group.memberIds.flatMap((id) => userOf(state, id) ?? []);
  const write = can("applyAccess") && !source;
  const others = (list: readonly User[]) => list.filter((u) => u.id !== myId);
  const selection = useSelection(others(people));
  const was = groupOf(server, group.id);
  return (
    <>
      {source && <Lock group={group} source={source} />}
      <Card
        title={t("access.groupCount", { n: people.length })}
        head={
          source ? (
            <SyncButton catalogId={source.catalogId} groupId={group.id} status={source.status} />
          ) : (
            write && (
              <Button small primary onClick={() => setAdding(true)}>
                {t("access.addUsers")}
              </Button>
            )
          )
        }
      >
        <List
          name={`acc:group:${group.id}`}
          items={people}
          text={(u) => [u.login, u.name, u.email]}
          placeholder={t("access.user.find")}
          empty={t("access.groupEmptyList")}
          unit="access.unit.users"
          bar={
            write && others(people).length
              ? (found) => (
                  <PickBar found={others(found)} selection={selection}>
                    <Button
                      small
                      title={t("access.exportMembers", { n: people.length })}
                      onClick={() => {
                        saveCsv(fileName("group", group.name), usersCsv(state, people));
                        toast(t("access.exported", { n: people.length }));
                      }}
                    >
                      {t("access.exportCsv")}
                    </Button>
                    <Button
                      small
                      disabled={!selection.ids.size}
                      onClick={() => {
                        const ids = [...selection.ids];
                        if (change(removeMembers(group.id, ids)))
                          toast(t("access.excluded", { name: group.name, n: ids.length }));
                      }}
                    >
                      {t("access.excludeFrom")}
                    </Button>
                  </PickBar>
                )
              : undefined
          }
          head={(page) => (
            <tr>
              {write && <PickAll page={others(page)} selection={selection} />}
              <th>{t("access.login")}</th>
              <th>{t("access.name")}</th>
              <th>{t("access.from")}</th>
              <th>{t("access.otherRoles")}</th>
              <th>{t("access.state")}</th>
            </tr>
          )}
          row={(u) => (
            <tr key={u.id} className={rowClass(u, today, selection, !was || was.memberIds.includes(u.id) ? "" : "chg")}>
              {write && (u.id === myId ? <td className="acc-ck" /> : <PickOne user={u} selection={selection} />)}
              <td>
                <NodeLink node={`user:${u.id}`}>{u.login}</NodeLink> <LdapChip user={u} />{" "}
                {u.syncedGroupId && (
                  <span className="acc-chip sm" title={t("access.madeBySyncTip")}>
                    {t("access.madeBySync")}
                  </span>
                )}
              </td>
              <td>{u.name}</td>
              <td className="sub">{t(source ? "access.fromCatalogShort" : "access.manual")}</td>
              <td className="sub">
                {allRoleIds(state, u)
                  .filter((id) => !group.roleIds.includes(id))
                  .map((id) => roleOf(state, id)?.name)
                  .join(", ") || "—"}
              </td>
              <td>
                <UserState user={u} />
              </td>
            </tr>
          )}
        />
      </Card>
      {adding && <AddMembers group={group} onClose={() => setAdding(false)} />}
    </>
  );
}

function Lock({ group, source }: { group: UserGroup; source: NonNullable<UserGroup["source"]> }) {
  const t = useT();
  const ago = useSyncAgo();
  const { state } = useAccess();
  return (
    <>
      <div className="nt acc-lock">
        <Icon name="lock" size={16} />
        <div className="acc-lock-t">
          {t("access.groupLocked", {
            dn: source.dn,
            catalog: catalogOf(state, source.catalogId)?.name ?? group.name,
            at: ago(source.at),
          })}
        </div>
      </div>
      {source.status === "err" && <div className="nt err">{t("access.syncFailed", { reason: source.message })}</div>}
    </>
  );
}

function AddMembers({ group, onClose }: { group: UserGroup; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const { state, myId, change } = useAccess();
  const roles = group.roleIds.map((id) => `«${roleOf(state, id)?.name ?? id}»`).join(", ");
  return (
    <PickUsersDialog
      title={t("access.addToGroup", { name: group.name })}
      pool={state.users.filter((u) => u.id !== myId && !group.memberIds.includes(u.id))}
      empty={t("access.allInGroup")}
      note={
        roles
          ? t("access.willGetRoles", {
              list: roles,
              until: group.rolesUntil ? ` ${until(group.rolesUntil, words)}` : "",
            })
          : t("access.groupGivesNothing")
      }
      onClose={onClose}
      onDone={(ids) => {
        const ok = change(addMembers(group.id, ids));
        if (ok) toast(t("access.groupJoined", { name: group.name, n: ids.length }));
        return ok;
      }}
    />
  );
}
