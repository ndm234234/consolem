import "./members.css";
import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { BulkTerm } from "./BulkDialogs";
import { EndDate } from "./Controls";
import { saveCsv } from "../../ui/csv";
import { fileName, usersCsv } from "./csv";
import { assign, setRoleEnd, unassign } from "./edits";
import { List } from "./List";
import { equal, groupOf, roleOf, userOf, type AccessRole, type User } from "./model";
import { Card } from "./Page";
import { activeHolders, allRoleIds, holders, isActive, isPast, roleEnd, roleSources } from "./people";
import { PickUsersDialog } from "./PickUsers";
import { SyncState } from "./SyncState";
import { useGo } from "./useGo";
import { EndChip, GroupSource, NodeLink, rowClass, UserState, Via } from "./UserParts";
import { PickAll, PickBar, PickOne, useSelection } from "./Picks";

interface Props {
  role: AccessRole;
  locked: boolean;
}
/** Роль, «Назначения»: кому она назначена лично и через группы. */
export function Members({ role, locked }: Props) {
  const t = useT();
  const { feature } = useSystem();
  const { state, today, myId, change } = useAccess();
  const people = holders(state, role.id);
  const active = activeHolders(state, role.id, today).length;
  // Роль от группы снимают у группы
  const canPick = (u: User) => !locked && u.id !== myId && u.roleIds.includes(role.id);
  const pickable = people.filter(canPick);
  const selection = useSelection(pickable);
  const [open, setOpen] = useState<"add" | "term" | null>(null);
  const close = () => setOpen(null);
  const picked = [...selection.ids];
  return (
    <>
      {feature("accessRoleUntil") && <p className="acc-hint">{t("access.membersHint")}</p>}
      <ViaGroups role={role} />
      <Card
        title={
          people.length > active
            ? t("access.membersOffTitle", { n: active, off: people.length - active })
            : t("access.membersActive", { n: active })
        }
        head={
          !locked && (
            <Button small primary onClick={() => setOpen("add")}>
              {t("access.addUsers")}
            </Button>
          )
        }
      >
        <List
          name={`acc:members:${role.id}`}
          items={people}
          unit="access.unit.users"
          text={(u) => [u.login, u.name]}
          placeholder={t("access.findUser")}
          empty={t("access.roleEmptyList")}
          bar={
            pickable.length
              ? (found) => (
                  <PickBar found={found.filter(canPick)} selection={selection}>
                    <Button
                      small
                      disabled={!picked.length}
                      onClick={() => {
                        if (change(unassign(picked, role.id)))
                          toast(t("access.roleDropped", { name: role.name, n: picked.length }));
                      }}
                    >
                      {t("access.dropRole")}
                    </Button>
                    {feature("accessRoleUntil") && (
                      <Button small disabled={!picked.length} onClick={() => setOpen("term")}>
                        {t("access.roleTerm")}
                      </Button>
                    )}
                    <Button
                      small
                      title={t("access.allOfRole", { n: people.length })}
                      onClick={() => {
                        saveCsv(fileName("role", role.name), usersCsv(state, people));
                        toast(t("access.exported", { n: people.length }));
                      }}
                    >
                      {t("access.exportCsv")}
                    </Button>
                  </PickBar>
                )
              : undefined
          }
          head={(page) => (
            <tr>
              {!locked && <PickAll page={page.filter(canPick)} selection={selection} />}
              <th>{t("access.login")}</th>
              <th>{t("access.name")}</th>
              <th>{t("access.state")}</th>
              <th>{t("access.from")}</th>
              {feature("accessRoleUntil") && <th>{t("access.roleUntil")}</th>}
              <th>{t("access.otherRoles")}</th>
              <th />
            </tr>
          )}
          row={(u) => (
            <MemberRow key={u.id} role={role} user={u} locked={locked} selection={selection} pickable={canPick(u)} />
          )}
        />
      </Card>
      {open === "add" && (
        <PickUsersDialog
          title={t("access.addToRole", { name: role.name })}
          pool={state.users.filter((u) => u.id !== myId && !u.roleIds.includes(role.id))}
          empty={t("access.allInRole")}
          term
          onClose={close}
          onDone={(ids, until) => {
            const ok = change(assign(ids, role.id, until));
            if (ok) toast(t("access.roleGiven", { name: role.name, n: ids.length }));
            return ok;
          }}
        />
      )}
      {open === "term" && <BulkTerm ids={picked} roleId={role.id} onClose={close} />}
    </>
  );
}

interface RowProps extends Props {
  user: User;
  selection: ReturnType<typeof useSelection>;
  pickable: boolean;
}
function MemberRow({ role, user, locked, selection, pickable }: RowProps) {
  const t = useT();
  const go = useGo();
  const { feature } = useSystem();
  const { state, server, today, myId, change } = useAccess();
  const end = roleEnd(state, user, role.id);
  const was = userOf(server, user.id);
  const same = !!was && allRoleIds(server, was).includes(role.id) && equal(roleEnd(server, was, role.id), end);
  const source = roleSources(state, user).find((x) => x.roleId === role.id);
  const direct = user.roleIds.includes(role.id);
  const mine = user.id === myId;
  return (
    <tr className={rowClass(user, today, selection, same ? "" : "chg")}>
      {!locked && (pickable ? <PickOne user={user} selection={selection} /> : <td className="acc-ck" />)}
      <td>
        <NodeLink node={`user:${user.id}`}>{user.login}</NodeLink> <EndChip end={end} />
      </td>
      <td>{user.name}</td>
      <td>
        <UserState user={user} />
      </td>
      <td className="sub">{source && <Via source={source} />}</td>
      {feature("accessRoleUntil") && (
        <td>
          <EndDate
            label={t("access.roleUntil")}
            value={direct ? (user.roleUntil[role.id] ?? null) : end}
            disabled={locked || mine || !direct}
            quick
            onChange={(date) => change(setRoleEnd(user.id, role.id, date))}
          />
        </td>
      )}
      <td className="sub">
        {allRoleIds(state, user)
          .filter((id) => id !== role.id)
          .map((id) => roleOf(state, id)?.name)
          .join(", ")}
      </td>
      <td>
        <div className="acc-take">
          {isActive(user, today) && !isPast(end, today) && (
            <button
              type="button"
              className="lk lk-act acc-effl"
              title={t("access.effectiveHint")}
              onClick={() => go(`user:${user.id}`, "access")}
            >
              {t("access.effective")} →
            </button>
          )}
          {!locked && !mine && (
            <Button
              small
              disabled={!direct}
              title={
                direct ? undefined : t("access.dropAtGroup", { name: groupOf(state, source?.via ?? "")?.name ?? "" })
              }
              onClick={() => change(unassign(user.id, role.id))}
            >
              {t("access.take")}
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function ViaGroups({ role }: { role: AccessRole }) {
  const t = useT();
  const go = useGo();
  const { state } = useAccess();
  const groups = state.groups.filter((g) => g.roleIds.includes(role.id));
  if (!groups.length) return null;
  return (
    <Card title={t("access.throughGroups", { n: groups.length })}>
      <table className="acc-tbl">
        <thead>
          <tr>
            <th>{t("access.group")}</th>
            <th>{t("access.membersCount")}</th>
            <th>{t("access.composition")}</th>
            <th>{t("access.sync")}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.id} className="click" onClick={() => go(`ug:${g.id}`)}>
              <td>
                <NodeLink node={`ug:${g.id}`}>{g.name}</NodeLink>
              </td>
              <td>{g.memberIds.length}</td>
              <td>
                <GroupSource group={g} />
              </td>
              <td>
                {g.source ? (
                  <SyncState status={g.source.status} at={g.source.at} message={g.source.message} />
                ) : (
                  <span className="sub">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
