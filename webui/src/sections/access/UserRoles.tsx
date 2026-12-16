import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";

import { EndDate } from "./Controls";
import { isFixed } from "./dropRoles";
import { addMembers, removeMembers, setRoleEnd } from "./edits";
import { catalogOf, groupOf, groupsOf, roleOf, type User } from "./model";
import { Card } from "./Page";
import { isPast, roleEnd, roleSources } from "./people";
import { isSupervised, supervision } from "./plan";
import { useDropRoles } from "./useDropRoles";
import { UserRolesDialog } from "./UserRolesDialog";
import { EndChip, GroupRoles, GroupSource, GroupTerm, NodeLink, Via } from "./UserParts";
import { useWords } from "./useWords";

function Section({
  title,
  add,
  empty,
  head,
  children,
}: {
  title: string;
  add: ReactNode;
  empty: string | false;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card title={title} head={add}>
      {empty ? (
        <p className="sub">{empty}</p>
      ) : (
        <table className="acc-tbl">
          <thead>{head}</thead>
          <tbody>{children}</tbody>
        </table>
      )}
    </Card>
  );
}

export function UserRoles({ user }: { user: User }) {
  const t = useT();
  const words = useWords();
  const { can, feature } = useSystem();
  const { state, today, myId, change } = useAccess();
  const write = can("applyAccess") && user.id !== myId;
  // Система без сроков назначений (с 0.77.0): столбца срока нет
  const until = feature("accessRoleUntil");
  const list = roleSources(state, user);
  const [editing, setEditing] = useState(false);
  const { drop, window: lastRole } = useDropRoles();
  return (
    <Section
      title={t("access.rolesCount", { n: list.length })}
      add={
        write && (
          <>
            <Button small onClick={() => setEditing(true)}>
              {t("access.roles.edit")}
            </Button>
            {editing && <UserRolesDialog user={user} drop={drop} onClose={() => setEditing(false)} />}
            {lastRole}
          </>
        )
      }
      empty={!list.length && t("access.noRolesYet")}
      head={
        <tr>
          <th>{t("access.role")}</th>
          <th>{t("access.from")}</th>
          <th>{t("access.functions")}</th>
          <th>{t("access.scheduleAndBoss")}</th>
          {until && <th>{t("access.roleUntil")}</th>}
          <th />
        </tr>
      }
    >
      {list.map((source) => {
        const role = roleOf(state, source.roleId);
        if (!role) return null;
        const end = roleEnd(state, user, role.id);
        const boss = role.supervision.roleId && roleOf(state, role.supervision.roleId)?.name;
        return (
          <tr key={role.id} className={isPast(end, today) ? "off" : ""}>
            <td>
              <NodeLink node={`role:${role.id}`}>{role.name}</NodeLink> <EndChip end={end} />
            </td>
            <td className="sub">
              <Via source={source} />
            </td>
            <td className="sub">{words.rights(role)}</td>
            <td className="sub">
              {words.schedule?.(role)}
              {isSupervised(role) && boss && (
                <>
                  <br />
                  {supervision(role, boss, words)}
                </>
              )}
            </td>
            {until && (
              <td>
                <EndDate
                  label={t("access.roleUntil")}
                  value={source.via ? end : (user.roleUntil[role.id] ?? null)}
                  disabled={!write || !!source.via}
                  title={
                    source.via
                      ? t("access.termAtGroup", { name: groupOf(state, source.via)?.name ?? "" })
                      : t("access.termTip")
                  }
                  quick
                  onChange={(date) => change(setRoleEnd(user.id, role.id, date))}
                />
              </td>
            )}
            <td style={{ textAlign: "end" }}>
              {write && !source.via && (
                <Button
                  small
                  disabled={isFixed(state, user, role.id)}
                  title={isFixed(state, user, role.id) ? t("access.builtin.keepRole") : undefined}
                  onClick={() => drop({ ids: [user.id], roleIds: [role.id] })}
                >
                  {t("access.take")}
                </Button>
              )}
            </td>
          </tr>
        );
      })}
    </Section>
  );
}

export function UserGroups({ user }: { user: User }) {
  const t = useT();
  const { can, feature } = useSystem();
  const until = feature("accessRoleUntil");
  const { state, myId, change } = useAccess();
  const write = can("applyAccess") && user.id !== myId;
  const mine = groupsOf(state, user.id);
  const free = state.groups.filter((g) => !g.source && !mine.includes(g));
  return (
    <Section
      title={t("access.userGroupsCount", { n: mine.length })}
      add={
        write && (
          <select
            style={{ width: "auto", minWidth: 220 }}
            aria-label={t("access.joinGroup")}
            value=""
            onChange={(e) => {
              const name = groupOf(state, e.target.value)?.name ?? "";
              if (change(addMembers(e.target.value, [user.id]))) toast(t("access.userJoined", { name }));
            }}
          >
            <option value="">{t("access.joinGroup")}</option>
            {free.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )
      }
      empty={!mine.length && t("access.noGroupsYet")}
      head={
        <tr>
          <th>{t("access.group")}</th>
          <th>{t("access.composition")}</th>
          <th>{t("access.groupRoles")}</th>
          {until && <th>{t("access.term")}</th>}
          <th />
        </tr>
      }
    >
      {mine.map((g) => (
        <tr key={g.id}>
          <td>
            <NodeLink node={`ug:${g.id}`}>{g.name}</NodeLink>
          </td>
          <td>
            <GroupSource group={g} />
          </td>
          <td>
            <GroupRoles group={g} />
          </td>
          {until && (
            <td>
              <GroupTerm group={g} />
            </td>
          )}
          <td style={{ textAlign: "end" }}>
            <Button
              small
              disabled={!write || !!g.source}
              title={
                user.id === myId
                  ? t("access.ownGroups")
                  : g.source
                    ? t("access.catalogMembers", { name: catalogOf(state, g.source.catalogId)?.name ?? "" })
                    : undefined
              }
              onClick={() => {
                if (change(removeMembers(g.id, [user.id]))) toast(t("access.userLeft", { name: g.name }));
              }}
            >
              {t("access.exclude")}
            </Button>
          </td>
        </tr>
      ))}
    </Section>
  );
}
