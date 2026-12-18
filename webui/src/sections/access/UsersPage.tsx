import "./twoFactor.css";
import "./user.css";
import type { ReactNode } from "react";
import { compareText } from "../../core/i18n/compare";
import { useT } from "../../core/i18n/I18n";
import { keep, useKept } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNow } from "../../core/now";
import { useTwoFactorRights } from "../../form/twoFactor/queries";
import { useTwoFactorScope } from "../../form/twoFactor/scope";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { editedUsers } from "./changes";
import { ExportUsers } from "./ExportUsers";
import { List, type ListFilter } from "./List";
import { catalogOf, groupsOf, roleOf, type User } from "./model";
import { ListPage, PlainCard } from "./Page";
import { allRoleIds, isStale } from "./people";
import { RowMenu } from "./TreeMenu";
import { TwoFactorMark } from "./TwoFactorState";
import { useCatalogs } from "./useCatalogs";
import { useGo } from "./useGo";
import { useStartUser } from "./useLoginRules";
import { LdapChip, RoleChips, RoleCount, rowClass, UserState } from "./UserParts";
import { PickAll, PickOne, RolesPicked } from "./Picks";
import { COLUMN_LABELS, ColumnsMenu, useColumns, type RolesView } from "./UserColumns";
import type { ColumnId } from "./columnOrder";
import { UserFilter, useLiveFacets } from "./UserFilter";
import { bySort, isFiltered, nextSort, NO_FACETS, passes, type Sort, type UserFacets } from "./filterUsers";
import { UsersBar } from "./UsersBar";
import { usePicks } from "./usePicks";
import { useAccessReference, useAgo, useDate } from "./useWords";
import { startWizard } from "./wizardStore";

/** Уже этого столбец не бывает, px. */
const WIDTHS: Record<ColumnId | "login" | "check", number> = {
  check: 28,
  login: 140,
  name: 140,
  email: 190,
  source: 150,
  roles: 230,
  twoFactor: 130,
  created: 100,
  lastLogin: 110,
  state: 110,
};

export function UsersPage() {
  const t = useT();
  const { can } = useSystem();
  const { state, today } = useAccess();
  const { staleDays, expiringSoonDays } = useAccessReference();
  const startUser = useStartUser();
  const now = useNow();
  const [facets, setFacets] = useKept("acc:users.facets", NO_FACETS);
  const live = useLiveFacets(facets);
  const scope = useTwoFactorScope();
  const terms = { today, now, staleDays, soonDays: expiringSoonDays, scope };
  const selection = usePicks().users;
  // Отбор сменили — выбранное сбрасывается: действие не заденет тех, кого уже не видно
  const pick = (next: UserFacets) => {
    setFacets(next);
    keep("acc:users.page", 1);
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
      <UserTable
        filter={{
          on: isFiltered(live),
          test: (u) => passes(state, live, u, terms),
          none: t("access.noSuchUsers"),
          panel: (folded, found, shown) => (
            <UserFilter
              folded={folded}
              value={facets}
              onChange={pick}
              shown={shown}
              total={state.users.length}
              countOf={(patch) => found.filter((u) => passes(state, { ...live, ...patch }, u, terms)).length}
            />
          ),
        }}
      />
    </ListPage>
  );
}

function UserTable({ filter }: { filter: ListFilter<User> }) {
  const t = useT();
  const go = useGo();
  const ago = useAgo();
  const date = useDate();
  const { can } = useSystem();
  const { state, server, today, myId } = useAccess();
  const { staleDays } = useAccessReference();
  const catalogs = useCatalogs() === true;
  const { ready: tfa } = useTwoFactorRights();
  const edited = editedUsers(server, state);
  const write = can("applyAccess");
  const { users: selection, roles, kind, offUser } = usePicks();
  const [view, setView] = useKept<RolesView>("acc:users.roles", "names");
  const [columns, setColumns] = useColumns();
  const [sort, setSort] = useKept<Sort | null>("acc:users.sort", null);
  const has = (id: ColumnId) => (id !== "source" || catalogs) && (id !== "twoFactor" || tfa);
  const shown = columns.filter((c) => c.on && has(c.id)).map((c) => c.id);
  const sourceOf = (u: User) =>
    u.catalogId ? `LDAP: ${catalogOf(state, u.catalogId)?.name ?? u.catalogId}` : t("ldap.new.local");
  // Столбец убрали или его нет в системе — порядка по нему тоже нет
  const sorted = sort && (sort.by === "login" || shown.includes(sort.by)) ? sort : null;
  const head = (id: ColumnId | "login", className?: string) => {
    const label = t(id === "login" ? "access.login" : COLUMN_LABELS[id]);
    if (id === "roles" || id === "twoFactor" || id === "state") return <th key={id}>{label}</th>;
    const on = sorted?.by === id;
    return (
      <th key={id} className={className} aria-sort={on ? (sorted.desc ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          className={on ? "acc-sort on" : "acc-sort"}
          onClick={() => {
            setSort(nextSort(sorted, id));
            keep("acc:users.page", 1);
          }}
        >
          {label}
          <Icon name={on && sorted.desc ? "arrow-down" : "arrow-up"} size={12} />
        </button>
      </th>
    );
  };
  const cell: Record<ColumnId, (u: User) => ReactNode> = {
    name: (u) => (
      <td key="name" className="acc-name" title={u.name}>
        {u.name}
      </td>
    ),
    email: (u) => (
      <td key="email" className="acc-mail">
        {u.email}
      </td>
    ),
    source: (u) => {
      const login = u.ldapLink?.login;
      return (
        <td key="source">
          {sourceOf(u)}
          {u.catalogId && login && login !== u.login && <small className="acc-cmt">{login}</small>}
        </td>
      );
    },
    roles: (u) => <td key="roles">{view === "names" ? <RoleChips user={u} /> : <RoleCount user={u} />}</td>,
    twoFactor: (u) => (
      <td key="twoFactor" className="tfr-col">
        <TwoFactorMark user={u} />
      </td>
    ),
    created: (u) => (
      <td key="created" className="sub acc-day">
        {u.createdDate ? date(u.createdDate) : "—"}
      </td>
    ),
    lastLogin: (u) => (
      <td key="lastLogin" className={isStale(u, today, staleDays) ? "acc-warn" : "sub"}>
        {ago(u.lastLoginDate)}
      </td>
    ),
    state: (u) => (
      <td key="state">
        <UserState user={u} />
      </td>
    ),
  };
  return (
    <PlainCard label={t("access.users")}>
      <List
        name="acc:users"
        items={state.users}
        filter={filter}
        tools={(found) => (
          <>
            {write && <ExportUsers users={found} title={t("access.exportFound", { n: found.length })} />}
            <ColumnsMenu columns={columns} has={has} onChange={setColumns} roles={view} onRoles={setView} />
          </>
        )}
        order={sorted ? bySort(sorted, (a, b) => compareText(a, b, true), sourceOf) : undefined}
        className={write ? "acc-tbl acc-users" : "acc-tbl acc-users ro"}
        wide={(write ? WIDTHS.check : 0) + WIDTHS.login + shown.reduce((n, id) => n + WIDTHS[id], 0)}
        text={(u) => [
          u.login,
          u.name,
          u.email,
          ...allRoleIds(state, u).map((id) => roleOf(state, id)?.name),
          ...groupsOf(state, u.id).map((g) => g.name),
        ]}
        placeholder={t("access.user.findAll")}
        empty={t("access.noUsers")}
        bar={
          write
            ? (found) =>
                kind === "role" ? <RolesPicked n={roles.ids.size} /> : <UsersBar found={found} selection={selection} />
            : undefined
        }
        unit="access.unit.users"
        head={(page) => (
          <tr>
            {write && <PickAll title="access.pickPageAll" page={page} selection={selection} off={offUser("")} />}
            {head("login", "acc-stick")}
            {shown.map((id) => head(id))}
          </tr>
        )}
        row={(u) => (
          <RowMenu
            key={u.id}
            node={`user:${u.id}`}
            area={
              <tr className={rowClass(u, today, selection, "click")} onClick={() => go(`user:${u.id}`)}>
                {write && <PickOne user={u} selection={selection} off={offUser(u.id)} />}
                <td className="acc-stick">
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
                {shown.map((id) => cell[id](u))}
              </tr>
            }
          />
        )}
      />
    </PlainCard>
  );
}
