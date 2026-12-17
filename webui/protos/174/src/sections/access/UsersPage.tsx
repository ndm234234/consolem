import "./twoFactor.css";
import "./user.css";
import { useKept } from "../../core/kept";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNow } from "../../core/now";
import { useTwoFactorRights } from "../../form/twoFactor/queries";
import { useTwoFactorScope } from "../../form/twoFactor/stub";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { editedUsers } from "./changes";
import { Filters } from "./Controls";
import { List } from "./List";
import { isLocked } from "./lock";
import { groupOf, groupsOf, roleOf, type User } from "./model";
import { Card, ListPage } from "./Page";
import { activeRoles, allRoleIds, isPast, isSoon, isStale, roleEnd } from "./people";
import { RowMenu } from "./TreeMenu";
import { TwoFactorMark } from "./TwoFactorState";
import { inFilter, TFA_FILTERS, type TwoFactorFilter } from "./twoFactorNeed";
import { useGo } from "./useGo";
import { useStartUser } from "./useLoginRules";
import { LdapChip, RoleChips, RoleCount, rowClass, UserState } from "./UserParts";
import { PickAll, PickOne, useSelection } from "./Picks";
import { UsersBar } from "./UsersBar";
import { useAccessReference, useAgo } from "./useWords";
import { startWizard } from "./wizardStore";

const FILTERS = ["all", "noRoles", "off", "locked", "stale", "expired", "soon", "ldap", "many"] as const;
type Filter = (typeof FILTERS)[number];

export function UsersPage() {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, today, myId } = useAccess();
  const { staleDays, expiringSoonDays } = useAccessReference();
  const startUser = useStartUser();
  const now = useNow();
  const [filter, setFilter] = useKept<Filter>("acc:users.filter", "all");
  const [wantedRole, setRoleId] = useKept("acc:users.role", "");
  const roleId = roleOf(state, wantedRole) ? wantedRole : "";
  const [source, setSource] = useKept("acc:users.source", "");
  const [wantedGroup, setGroupId] = useKept("acc:users.group", "");
  // Группы нет (или система без групп) — отбор по ней не прячет всех
  const groupId = groupOf(state, wantedGroup) ? wantedGroup : "";
  const { ready: hasTfa } = useTwoFactorRights();
  const scope = useTwoFactorScope();
  const [wantedTfa, setTfa] = useKept<TwoFactorFilter | "">("acc:users.tfa", "");
  const tfa = hasTfa ? wantedTfa : "";
  const ends = (u: User) => [u.expiresDate, ...allRoleIds(state, u).map((id) => roleEnd(state, u, id))];
  const tests: Record<Filter, (u: User) => boolean> = {
    all: () => true,
    noRoles: (u) => !activeRoles(state, u, today).length,
    off: (u) => !u.enabled,
    locked: (u) => isLocked(u, now),
    stale: (u) => isStale(u, today, staleDays),
    expired: (u) => ends(u).some((d) => isPast(d, today)),
    soon: (u) => ends(u).some((d) => isSoon(d, today, expiringSoonDays)),
    ldap: (u) => !!u.catalogId,
    many: (u) => activeRoles(state, u, today).length > 1,
  };
  const base = state.users.filter(
    (u) =>
      (!roleId || allRoleIds(state, u).includes(roleId)) &&
      (!source || (source === "ldap") === !!u.catalogId) &&
      (!groupId || groupsOf(state, u.id).some((g) => g.id === groupId)) &&
      (!tfa || inFilter(tfa, state, u, today, scope)),
  );
  const selection = useSelection(
    state.users.filter((u) => u.id !== myId),
    myId,
  );
  // Отбор сменили — выбранное сбрасывается: действие не заденет тех, кого уже не видно
  const pick = (set: () => void) => {
    set();
    selection.clear();
  };
  return (
    <ListPage
      at="users"
      actions={
        can("applyAccess") && (
          <>
            <Button small onClick={() => startWizard("import")}>
              {t("access.importCsv")}
            </Button>
            <Button small primary onClick={() => startUser()}>
              {t("access.newUser")}
            </Button>
          </>
        )
      }
    >
      <Filters
        value={filter}
        onChange={(v) => pick(() => setFilter(v))}
        items={FILTERS.filter((f) => f !== "ldap" || feature("accessCatalogs")).map(
          (f) => [f, t(`access.filter.${f}`, { days: staleDays }), base.filter(tests[f]).length] as const,
        )}
      >
        <select
          className="acc-fsel"
          aria-label={t("access.role")}
          value={roleId}
          onChange={(e) => pick(() => setRoleId(e.target.value))}
        >
          <option value="">{t("access.roleAny")}</option>
          {state.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {t("access.roleIs", { name: r.name })}
            </option>
          ))}
        </select>
        {hasTfa && (
          <select
            className="acc-fsel"
            aria-label={t("twoFactor.label")}
            value={tfa}
            onChange={(e) => pick(() => setTfa(e.target.value as TwoFactorFilter | ""))}
          >
            <option value="">{t("tfaRule.filter.any")}</option>
            {TFA_FILTERS.map((f) => (
              <option key={f} value={f}>
                {t(`tfaRule.filter.${f}`)}
              </option>
            ))}
          </select>
        )}
        {feature("accessCatalogs") && (
          <select
            className="acc-fsel"
            aria-label={t("access.source")}
            value={source}
            onChange={(e) => pick(() => setSource(e.target.value))}
          >
            <option value="">{t("access.sourceAny")}</option>
            <option value="local">{t("access.sourceLocal")}</option>
            <option value="ldap">{t("access.sourceLdap")}</option>
          </select>
        )}
        {can("listAccessGroups") && (
          <select
            className="acc-fsel"
            aria-label={t("access.group")}
            value={groupId}
            onChange={(e) => pick(() => setGroupId(e.target.value))}
          >
            <option value="">{t("access.groupAny")}</option>
            {state.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {t("access.groupIs", { name: g.name })}
              </option>
            ))}
          </select>
        )}
      </Filters>
      <UserTable users={base.filter(tests[filter])} selection={selection} />
    </ListPage>
  );
}

function UserTable({ users, selection }: { users: readonly User[]; selection: ReturnType<typeof useSelection> }) {
  const t = useT();
  const go = useGo();
  const ago = useAgo();
  const { can } = useSystem();
  const { state, server, today, myId } = useAccess();
  const { staleDays } = useAccessReference();
  const { ready: hasTfa } = useTwoFactorRights();
  const edited = editedUsers(server, state);
  const write = can("applyAccess");
  const [view, setView] = useKept<"names" | "count">("acc:users.roles", "names");
  return (
    <Card title={t("access.users")}>
      <List
        name="acc:users"
        items={users}
        text={(u) => [
          u.login,
          u.name,
          u.email,
          ...allRoleIds(state, u).map((id) => roleOf(state, id)?.name),
          ...groupsOf(state, u.id).map((g) => g.name),
        ]}
        placeholder={t("access.user.findAll")}
        empty={t(state.users.length ? "access.noSuchUsers" : "access.noUsers")}
        bar={write ? (found) => <UsersBar found={found} selection={selection} /> : undefined}
        unit="access.unit.users"
        head={(page) => (
          <tr>
            {write && <PickAll title="access.pickPageAll" page={page} selection={selection} />}
            <th>{t("access.login")}</th>
            <th>{t("access.name")}</th>
            <th>
              <span className="acc-roles-head">
                {t("access.roles")}
                <span className="acc-seg" role="group" aria-label={t("access.roles.view")}>
                  {(["names", "count"] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={id === view ? "on" : ""}
                      aria-pressed={id === view}
                      onClick={() => setView(id)}
                    >
                      {t(id === "names" ? "access.roles.asNames" : "access.roles.asCount")}
                    </button>
                  ))}
                </span>
              </span>
            </th>
            {hasTfa && <th>{t("twoFactor.label")}</th>}
            <th>{t("access.lastLogin")}</th>
            <th>{t("access.state")}</th>
          </tr>
        )}
        row={(u) => (
          <RowMenu
            key={u.id}
            node={`user:${u.id}`}
            area={
              <tr className={rowClass(u, today, selection, "click")} onClick={() => go(`user:${u.id}`)}>
                {write && <PickOne user={u} selection={selection} disabled={u.id === myId} />}
                <td>
                  <button type="button" className="lk">
                    {u.login}
                  </button>{" "}
                  {u.id === myId && (
                    <>
                      · <span className="sub">{t("access.you")}</span>
                    </>
                  )}{" "}
                  <LdapChip user={u} />
                  {edited.has(u.id) && <span className="acc-mod"> ●</span>}
                </td>
                <td>{u.name}</td>
                <td>{view === "names" ? <RoleChips user={u} /> : <RoleCount user={u} />}</td>
                {hasTfa && (
                  <td className="tfr-col">
                    <TwoFactorMark user={u} />
                  </td>
                )}
                <td className={isStale(u, today, staleDays) ? "acc-warn" : "sub"}>{ago(u.lastLoginDate)}</td>
                <td>
                  <UserState user={u} />
                </td>
              </tr>
            }
          />
        )}
      />
    </Card>
  );
}
