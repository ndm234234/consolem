import "./user.css";
import type { ReactNode } from "react";
import { compareText } from "../../core/i18n/compare";
import { useT } from "../../core/i18n/I18n";
import { keep, useKept } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNow } from "../../core/now";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { editedUsers } from "./changes";
import { Filters } from "./Controls";
import { List, type ListFilter } from "./List";
import { isLocked } from "./lock";
import { catalogOf, groupsOf, roleOf, type User } from "./model";
import { Card, ListPage } from "./Page";
import { activeRoles, allRoleIds, isPast, isSoon, isStale, roleEnd } from "./people";
import { RowMenu } from "./TreeMenu";
import { useCatalogs } from "./useCatalogs";
import { useGo } from "./useGo";
import { useStartUser } from "./useLoginRules";
import { LdapChip, RoleChips, RoleCount, rowClass, UserState } from "./UserParts";
import { PickAll, PickOne } from "./Picks";
import { COLUMN_LABELS, ColumnsMenu, useColumns } from "./UserColumns";
import type { ColumnId } from "./columnOrder";
import { UserFilter, useLiveFacets } from "./UserFilter";
import { bySort, isFiltered, nextSort, NO_FACETS, passes, type Sort } from "./filterUsers";
import { UsersBar } from "./UsersBar";
import { usePicks } from "./usePicks";
import { useAccessReference, useAgo, useDate } from "./useWords";
import { startWizard } from "./wizardStore";

const FILTERS = ["all", "noRoles", "off", "locked", "stale", "expired", "soon", "many"] as const;
type Filter = (typeof FILTERS)[number];
/** Уже этого столбец не бывает, px. */
const WIDTHS: Record<ColumnId | "login" | "check", number> = {
  check: 28,
  login: 140,
  name: 140,
  email: 190,
  source: 150,
  roles: 230,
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
  const [filter, setFilter] = useKept<Filter>("acc:users.filter", "all");
  const [facets, setFacets] = useKept("acc:users.facets", NO_FACETS);
  const live = useLiveFacets(facets);
  const ends = (u: User) => [u.expiresDate, ...allRoleIds(state, u).map((id) => roleEnd(state, u, id))];
  const tests: Record<Filter, (u: User) => boolean> = {
    all: () => true,
    noRoles: (u) => !activeRoles(state, u, today).length,
    off: (u) => !u.enabled,
    locked: (u) => isLocked(u, now),
    stale: (u) => isStale(u, today, staleDays),
    expired: (u) => ends(u).some((d) => isPast(d, today)),
    soon: (u) => ends(u).some((d) => isSoon(d, today, expiringSoonDays)),
    many: (u) => activeRoles(state, u, today).length > 1,
  };
  const selection = usePicks().users;
  // Отбор сменили — выбранное сбрасывается: действие не заденет тех, кого уже не видно
  const pick = (set: () => void) => {
    set();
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
          test: (u) => passes(state, live, u) && tests[filter](u),
          none: t("access.noSuchUsers"),
          panel: (folded, found, shown) => (
            <UserFilter
              folded={folded}
              value={facets}
              onChange={(next) => pick(() => setFacets(next))}
              shown={shown}
              total={state.users.length}
              countOf={(source) =>
                found.filter((u) => passes(state, { ...live, source }, u) && tests[filter](u)).length
              }
            />
          ),
        }}
        quick={(found) => {
          const base = found.filter((u) => passes(state, live, u));
          return (
            <Filters
              value={filter}
              onChange={(v) => pick(() => setFilter(v))}
              items={FILTERS.map(
                (f) => [f, t(`access.filter.${f}`, { days: staleDays }), base.filter(tests[f]).length] as const,
              )}
            />
          );
        }}
      />
    </ListPage>
  );
}

interface TableProps {
  filter: ListFilter<User>;
  quick: (found: readonly User[]) => ReactNode;
}
function UserTable({ filter, quick }: TableProps) {
  const t = useT();
  const go = useGo();
  const ago = useAgo();
  const date = useDate();
  const { can } = useSystem();
  const { state, server, today, myId } = useAccess();
  const { staleDays } = useAccessReference();
  const catalogs = useCatalogs() === true;
  const edited = editedUsers(server, state);
  const write = can("applyAccess");
  const { users: selection, offUser } = usePicks();
  const [view, setView] = useKept<"names" | "count">("acc:users.roles", "names");
  const [columns, setColumns] = useColumns();
  const [sort, setSort] = useKept<Sort | null>("acc:users.sort", null);
  const has = (id: ColumnId) => id !== "source" || catalogs;
  const shown = columns.filter((c) => c.on && has(c.id)).map((c) => c.id);
  const sourceOf = (u: User) =>
    u.catalogId ? `LDAP: ${catalogOf(state, u.catalogId)?.name ?? u.catalogId}` : t("ldap.new.local");
  // Столбец убрали или его нет в системе — порядка по нему тоже нет
  const sorted = sort && (sort.by === "login" || shown.includes(sort.by)) ? sort : null;
  const head = (id: ColumnId | "login", className?: string) => {
    const label = t(id === "login" ? "access.login" : COLUMN_LABELS[id]);
    if (id === "roles") return <RolesHead key={id} view={view} onView={setView} />;
    if (id === "state") return <th key={id}>{label}</th>;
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
    name: (u) => <td key="name">{u.name}</td>,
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
    <Card title={t("access.users")}>
      <List
        name="acc:users"
        items={state.users}
        filter={filter}
        quick={quick}
        tools={<ColumnsMenu columns={columns} has={has} onChange={setColumns} />}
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
        bar={write ? (found) => <UsersBar found={found} selection={selection} /> : undefined}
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
    </Card>
  );
}

interface HeadProps {
  view: "names" | "count";
  onView: (view: "names" | "count") => void;
}
function RolesHead({ view, onView }: HeadProps) {
  const t = useT();
  return (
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
              onClick={() => onView(id)}
            >
              {t(id === "names" ? "access.roles.asNames" : "access.roles.asCount")}
            </button>
          ))}
        </span>
      </span>
    </th>
  );
}
