import { Fragment, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useKept, useKeptQuery } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Chevron } from "../../ui/Chevron";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { useAccess } from "./AccessProvider";
import { editedRoles } from "./changes";
import { DeleteRoles } from "./Delete";
import { List } from "./List";
import { roleOf, type AccessRole, type User } from "./model";
import { useRoleSync } from "./RoleSync";
import { Card, ListPage } from "./Page";
import { activeHolders, holders, isEmptyRole, roleSources } from "./people";
import { PickAll, PickBar, PickCell, PickOne, type Selection } from "./Picks";
import { RowOrder } from "./rowOrder";
import { RowMenu } from "./TreeMenu";
import { useAssignPeople } from "./useAssignPeople";
import { useCompare, useGo } from "./useGo";
import { usePicks, type Picks } from "./usePicks";
import { LdapChip, rowClass, UserState, Via } from "./UserParts";
import { UsersBar } from "./UsersBar";
import { useWords } from "./useWords";
import { startWizard } from "./wizardStore";

/** Людей роли, найденных словами: роль нашли и по ним. */
const foundIn = (people: readonly User[], q: string) => (q ? people.filter((u) => matches(q, u.login, u.name)) : []);
/** Сколько людей роли видно сразу. */
const FEW = 12;

export function RolesPage() {
  const t = useT();
  const go = useGo();
  const words = useWords();
  const { state, server, today, isMine } = useAccess();
  const edited = editedRoles(server, state);
  const write = useSystem().can("applyAccess");
  const picks = usePicks();
  const { roles: selection, kind } = picks;
  const [query] = useKeptQuery(NAME);
  const q = query.trim();
  const folds = useFolds(q);
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const cols = write ? 5 : 4;
  const isFound = (r: AccessRole, words: string) =>
    matches(words, r.name, r.comment) || foundIn(holders(state, r.id), words).length > 0;
  /** Люди под раскрытой ролью; свёрнута — никого */
  const under = (r: AccessRole): readonly User[] => {
    const people = holders(state, r.id);
    const hits = foundIn(people, q);
    return folds.isOpen(r.id, hits.length > 0) ? (hits.length ? hits : people) : [];
  };
  const drawn = (r: AccessRole) => (whole.has(`${q}/${r.id}`) ? under(r) : under(r).slice(0, FEW));
  // Порядок людей на экране — сквозной: Shift выбирает и через границу ролей
  const order = state.roles
    .filter((r) => isFound(r, q))
    .flatMap((r) => drawn(r).map((u) => ({ key: rowKey(r, u), id: u.id })));
  return (
    <ListPage at="roles" actions={<RoleActions />}>
      {!state.roles.some((r) => !r.global.unr) && <div className="nt">{t("access.noRolesButAdmin")}</div>}
      <Card title={t("access.roles")}>
        <List
          name={NAME}
          items={state.roles}
          text={(r) => [r.name, r.comment]}
          match={isFound}
          placeholder={t("lists.roles.find")}
          empty={t("common.nothing")}
          unit="lists.roles.unit"
          className="acc-tbl acc-roles"
          bar={
            write
              ? (found) =>
                  kind === "user" ? (
                    <UsersBar
                      found={[...new Set(found.flatMap(under))]}
                      all="lists.roles.pickOpen"
                      selection={picks.users}
                    />
                  ) : (
                    <RolesBar roles={found} selection={selection} />
                  )
              : undefined
          }
          head={(page) => (
            <tr>
              {write && (
                <PickAll
                  title="access.role.pickAll"
                  page={page}
                  selection={selection}
                  off={kind === "user" ? t("lists.pick.usersFirst") : undefined}
                />
              )}
              <th className="acc-roles-nm">{t("access.role")}</th>
              <th className="acc-roles-n">{t("lists.roles.count")}</th>
              <th>{t("access.activeUsers")}</th>
              <th>{t("access.functions")}</th>
            </tr>
          )}
          row={(r) => {
            const people = holders(state, r.id);
            const open = under(r).length > 0;
            return (
              <Fragment key={r.id}>
                <RowMenu
                  node={`role:${r.id}`}
                  area={
                    <tr className={selection.ids.has(r.id) ? "click sel" : "click"} onClick={() => go(`role:${r.id}`)}>
                      {write && (
                        <PickCell
                          id={r.id}
                          label={t("access.role.pick", { name: r.name })}
                          selection={selection}
                          off={picks.offRole(r.id)}
                        />
                      )}
                      <td>
                        <div className="acc-roles-l">
                          <button
                            type="button"
                            className="acc-fold"
                            aria-expanded={open}
                            aria-label={t("lists.roles.people", { name: r.name })}
                            disabled={!people.length}
                            title={people.length ? undefined : t("access.roleEmptyList")}
                            onClick={(e) => {
                              e.stopPropagation();
                              folds.flip(r.id);
                            }}
                          >
                            {people.length > 0 && <Chevron open={open} />}
                          </button>
                          <div>
                            <button type="button" className="lk">
                              <Marked text={r.name} q={q} />
                            </button>
                            {isMine(r.id) && (
                              <>
                                {" · "}
                                <span className="sub">{t("access.mineRole")}</span>
                              </>
                            )}
                            {edited.has(r.id) && <span className="acc-mod"> ●</span>}
                            <small className="acc-cmt">
                              <Marked text={r.comment} q={q} />
                            </small>
                          </div>
                        </div>
                      </td>
                      <td className="acc-num">{people.length}</td>
                      <td>
                        <Logins users={activeHolders(state, r.id, today)} />
                      </td>
                      <td className={isEmptyRole(r) || r.global.unr ? "acc-em" : ""}>{words.rights(r)}</td>
                    </tr>
                  }
                />
                {open && (
                  <tr className="acc-sub">
                    <td colSpan={cols}>
                      <RowOrder value={order}>
                        <RolePeople
                          role={r}
                          people={under(r)}
                          rows={drawn(r)}
                          q={q}
                          picks={picks}
                          onMore={() => setWhole(new Set([...whole, `${q}/${r.id}`]))}
                        />
                      </RowOrder>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          }}
        />
      </Card>
    </ListPage>
  );
}
const NAME = "acc:roles";
const rowKey = (r: AccessRole, u: User) => `${r.id}/${u.id}`;

/** Раскрытые роли. Поиск раскрывает те, где нашёл людей; сброс поиска возвращает прежнее раскрытие. */
function useFolds(q: string) {
  const [open, setOpen] = useKept<ReadonlySet<string>>("acc:roles.open", new Set());
  const [during, setDuring] = useState<{ q: string; ids: ReadonlySet<string> }>({ q: "", ids: new Set() });
  const flipped = q ? (during.q === q ? during.ids : new Set<string>()) : open;
  return {
    isOpen: (id: string, found: boolean) => flipped.has(id) !== (q !== "" && found),
    flip: (id: string) => {
      const next = new Set(flipped);
      if (!next.delete(id)) next.add(id);
      if (q) setDuring({ q, ids: next });
      else setOpen(next);
    },
  };
}

interface PeopleProps {
  role: AccessRole;
  people: readonly User[];
  /** Нарисованные: первые или все */
  rows: readonly User[];
  q: string;
  picks: Picks;
  onMore: () => void;
}
/** Пользователи роли под её строкой. */
function RolePeople({ role, people, rows, q, picks, onMore }: PeopleProps) {
  const t = useT();
  const go = useGo();
  const { state, today } = useAccess();
  const write = useSystem().can("applyAccess");
  const { users: selection } = picks;
  const able = selection.can(people);
  const n = able.filter((u) => selection.ids.has(u.id)).length;
  const off = picks.kind === "role" ? t("lists.pick.rolesFirst") : undefined;
  const all = t(q && people.length < holders(state, role.id).length ? "access.pickFound" : "lists.roles.pickAll", {
    n: able.length,
  });
  return (
    <>
      <table className="acc-tbl acc-people" aria-label={t("lists.roles.people", { name: role.name })}>
        <thead>
          <tr>
            {write && (
              <th className="acc-ck" title={off}>
                <input
                  type="checkbox"
                  aria-label={off === undefined ? all : `${all}. ${off}`}
                  disabled={off !== undefined || !able.length}
                  checked={n > 0 && n === able.length}
                  ref={(el) => {
                    if (el) el.indeterminate = n > 0 && n < able.length;
                  }}
                  onChange={(e) => selection.putAll(people, e.target.checked)}
                />
              </th>
            )}
            <th colSpan={4}>
              {write ? (
                <button
                  type="button"
                  className="lk lk-act"
                  title={off}
                  disabled={off !== undefined || !able.length}
                  onClick={() => selection.putAll(people, n < able.length)}
                >
                  {all}
                </button>
              ) : (
                t("access.found", { n: people.length })
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => {
            const source = roleSources(state, u).find((x) => x.roleId === role.id);
            return (
              <RowMenu
                key={u.id}
                node={`user:${u.id}`}
                area={
                  <tr className={rowClass(u, today, selection, "click")} onClick={() => go(`user:${u.id}`)}>
                    {write && (
                      <PickOne user={u} selection={selection} off={picks.offUser(u.id)} row={rowKey(role, u)} />
                    )}
                    <td>
                      <button type="button" className="lk">
                        <Marked text={u.login} q={q} />
                      </button>{" "}
                      <LdapChip user={u} />
                    </td>
                    <td>
                      <Marked text={u.name} q={q} />
                    </td>
                    <td className="sub">{source && <Via source={source} />}</td>
                    <td>
                      <UserState user={u} />
                    </td>
                  </tr>
                }
              />
            );
          })}
        </tbody>
      </table>
      {people.length > rows.length && (
        <button type="button" className="lk lk-act acc-more" onClick={onMore}>
          {t("add.showRest", { n: people.length - rows.length })}
        </button>
      )}
    </>
  );
}

/** Действия над выбранными ролями. */
function RolesBar({ roles, selection }: { roles: readonly AccessRole[]; selection: Selection }) {
  const t = useT();
  const { state } = useAccess();
  const [deleting, setDeleting] = useState(false);
  const picked = state.roles.filter((r) => selection.ids.has(r.id));
  const people = useAssignPeople(picked);
  return (
    <>
      <PickBar found={roles} all="access.role.pickAllN" selection={selection}>
        <Button small disabled={!picked.length || people.off !== undefined} title={people.off} onClick={people.start}>
          {people.label}
        </Button>
        <Button small danger disabled={!picked.length} onClick={() => setDeleting(true)}>
          {t("access.role.deletePicked")}
        </Button>
      </PickBar>
      {people.window}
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
