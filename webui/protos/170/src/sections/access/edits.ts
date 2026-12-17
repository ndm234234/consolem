import type { UserGroupSource } from "../../core/api/gen/contract.schemas";
import { groupsOf, omit, type AccessRole, type AccessState, type Catalog, type User, type UserGroup } from "./model";
import { withoutGone } from "./merge";
import { uuid } from "../../core/uuid";

/** Правка черновика: прежнее состояние → новое. */
export type Change = (state: AccessState) => AccessState;

const inList = <T extends { id: string }>(list: readonly T[], ids: ReadonlySet<string>, patch: (x: T) => Partial<T>) =>
  list.map((x) => (ids.has(x.id) ? { ...x, ...patch(x) } : x));
const asSet = (ids: string | readonly string[]) => new Set(typeof ids === "string" ? [ids] : ids);

export const patchRole =
  (id: string, patch: (r: AccessRole) => Partial<AccessRole>): Change =>
  (s) => ({ ...s, roles: inList(s.roles, asSet(id), patch) });
export const patchUsers =
  (ids: string | readonly string[], patch: (u: User) => Partial<User>): Change =>
  (s) => ({ ...s, users: inList(s.users, asSet(ids), patch) });
export const patchGroups =
  (ids: string | readonly string[], patch: (g: UserGroup) => Partial<UserGroup>): Change =>
  (s) => ({ ...s, groups: inList(s.groups, asSet(ids), patch) });
export const patchCatalog =
  (id: string, patch: (c: Catalog) => Partial<Catalog>): Change =>
  (s) => ({ ...s, catalogs: inList(s.catalogs, asSet(id), patch) });
/** Новый пароль каталога; пустой — прежний остаётся. */
export const setCatalogPassword =
  (id: string, password: string): Change =>
  (s) => ({
    ...s,
    catalogs: s.catalogs.map((c) => (c.id === id ? { ...omit(c, "password"), ...(password && { password }) } : c)),
  });
export const together =
  (...changes: Change[]): Change =>
  (s) =>
    changes.reduce((now, change) => change(now), s);

/** Копия без ключа. */
export const without = <T>(map: Readonly<Record<string, T>>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));
/** Ячейка прав: класс доступа папки или объекта. "" — снять. */
export function withCell(
  map: Readonly<Record<string, Readonly<Record<string, string>>>>,
  key: string,
  cls: string,
  level: string,
): Record<string, Record<string, string>> {
  const row = level ? { ...map[key], [cls]: level } : without(map[key] ?? {}, cls);
  return Object.keys(row).length ? { ...map, [key]: row } : without(map, key);
}
export const setFolderLevel = (roleId: string, folder: string, cls: string, level: string) =>
  patchRole(roleId, (r) => ({ folderAccess: withCell(r.folderAccess, folder, cls, level) }));
export const setObjectLevel = (roleId: string, object: string, cls: string, level: string) =>
  patchRole(roleId, (r) => ({ objectAccess: withCell(r.objectAccess, object, cls, level) }));
/** Уровень класса доступа у объекта; "" — снять исключение. */
export interface LevelEdit {
  object: string;
  cls: string;
  level: string;
}
/** Много исключений одной правкой: таблицу роли копируют один раз. */
export const setObjectLevels = (roleId: string, list: readonly LevelEdit[]) =>
  patchRole(roleId, (r) => {
    const objectAccess = { ...r.objectAccess };
    for (const { object, cls, level } of list) {
      const row = level ? { ...objectAccess[object], [cls]: level } : without(objectAccess[object] ?? {}, cls);
      if (Object.keys(row).length) objectAccess[object] = row;
      else Reflect.deleteProperty(objectAccess, object);
    }
    return { objectAccess };
  });
export const dropException = (roleId: string, object: string) =>
  patchRole(roleId, (r) => ({ objectAccess: without(r.objectAccess, object) }));
export const patchGlobal = (roleId: string, patch: (g: AccessRole["global"]) => Partial<AccessRole["global"]>) =>
  patchRole(roleId, (r) => ({ global: { ...r.global, ...patch(r.global) } }));
export const toggle = (list: readonly string[], code: string, on: boolean) =>
  on ? [...new Set([...list, code])] : list.filter((x) => x !== code);

// ── Назначения ──
/** Личное назначение роли. until не назван — прежний срок остаётся, null — бессрочно. */
export const assign = (userIds: string | readonly string[], roleId: string, until?: string | null) =>
  patchUsers(userIds, (u) => ({
    roleIds: toggle(u.roleIds, roleId, true),
    ...(until !== undefined && {
      roleUntil: until ? { ...u.roleUntil, [roleId]: until } : without(u.roleUntil, roleId),
    }),
  }));
export const unassign = (userIds: string | readonly string[], roleId: string) =>
  patchUsers(userIds, (u) => ({
    roleIds: toggle(u.roleIds, roleId, false),
    roleUntil: without(u.roleUntil, roleId),
  }));
/** Срок роли тем, кому она назначена лично. */
export const setRoleEnd =
  (userIds: string | readonly string[], roleId: string, until: string | null): Change =>
  (s) => {
    const ids = asSet(userIds);
    return assign(
      s.users.filter((u) => ids.has(u.id) && u.roleIds.includes(roleId)).map((u) => u.id),
      roleId,
      until,
    )(s);
  };
export const addMembers = (groupId: string, ids: readonly string[]) =>
  patchGroups(groupId, (g) => ({ memberIds: [...new Set([...g.memberIds, ...ids])] }));
export const removeMembers = (groupId: string, ids: readonly string[]) =>
  patchGroups(groupId, (g) => ({ memberIds: g.memberIds.filter((id) => !ids.includes(id)) }));

// ── Создать и удалить ──
export const addRole =
  (role: AccessRole): Change =>
  (s) => ({ ...s, roles: [...s.roles, role] });
export const addUser =
  (user: User): Change =>
  (s) => ({ ...s, users: [...s.users, user] });
export const addGroup =
  (group: UserGroup): Change =>
  (s) => ({ ...s, groups: [...s.groups, group] });
export const addCatalog =
  (catalog: Catalog): Change =>
  (s) => ({ ...s, catalogs: [...s.catalogs, catalog] });
export const deleteUsers =
  (ids: readonly string[]): Change =>
  (s) =>
    withoutGone({ ...s, users: s.users.filter((u) => !ids.includes(u.id)) });

/** Кого удалит вместе с собой группа каталога: завела синхронизация, ролей и других групп нет, ни разу не входил. */
const diesWith = (s: AccessState, groupId: string, myId: string) =>
  s.users.filter(
    (u) =>
      u.syncedGroupId === groupId &&
      u.id !== myId &&
      !u.roleIds.length &&
      !u.lastLoginDate &&
      groupsOf(s, u.id).every((g) => g.id === groupId),
  );
export const deleteGroup =
  (id: string, myId: string): Change =>
  (s) => {
    const dead = new Set(diesWith(s, id, myId).map((u) => u.id));
    return withoutGone({
      ...s,
      groups: s.groups.filter((g) => g.id !== id),
      users: s.users.filter((u) => !dead.has(u.id)).map((u) => (u.syncedGroupId === id ? omit(u, "syncedGroupId") : u)),
    });
  };

interface NewGroup {
  name: string;
  comment?: string;
  roleIds?: string[];
  rolesUntil?: string | null;
  memberIds?: string[];
  source?: UserGroupSource;
}
export const newGroup = ({
  name,
  comment = "",
  roleIds = [],
  rolesUntil = null,
  memberIds = [],
  source = null,
}: NewGroup): UserGroup => ({
  id: uuid(),
  name,
  comment,
  roleIds,
  rolesUntil,
  memberIds,
  source,
});
export const newUser = (login: string, rest: Partial<User> = {}): User => ({
  id: uuid(),
  login,
  name: "",
  email: "",
  enabled: true,
  roleIds: [],
  roleUntil: {},
  lastLoginDate: null,
  expiresDate: null,
  webSessions: 0,
  mobileSessions: 0,
  catalogId: null,
  ...rest,
});
/** Подключить группу каталога: кого ещё нет — завести, логин вместо имени. */
export const connectGroup =
  (group: UserGroup, logins: readonly string[], today: string): Change =>
  (s) => {
    const catalogId = group.source?.catalogId ?? null;
    const known = new Map(s.users.map((u) => [u.login.toLowerCase(), u.id]));
    // Логин в каталоге бывает другим: такой человек уже есть в системе
    for (const u of s.users)
      if (catalogId && u.catalogId === catalogId && u.ldapLink) known.set(u.ldapLink.login.toLowerCase(), u.id);
    const made = logins
      .filter((login) => !known.has(login.toLowerCase()))
      .map((login) =>
        newUser(login, {
          name: login,
          catalogId,
          syncedGroupId: group.id,
          createdDate: today,
        }),
      );
    const old = logins.flatMap((login) => known.get(login.toLowerCase()) ?? []);
    return {
      ...s,
      users: [...s.users, ...made],
      groups: [...s.groups, { ...group, memberIds: [...old, ...made.map((u) => u.id)] }],
    };
  };

/** Роль без единого права. */
export const emptyRights = (): AccessRole["global"] => ({
  unr: false,
  feat: [],
  ur: "NO",
  map: "FORBID",
  alert: "FORBID",
  bm: "NO",
  depth: 0,
  restr: {},
});
export const newRole = (name: string, rest: Partial<AccessRole> = {}): AccessRole => ({
  id: uuid(),
  name,
  comment: "",
  loginSchedule: 0,
  supervision: { roleId: null, login: false, export: false },
  global: emptyRights(),
  kindAccess: {},
  folderAccess: {},
  objectAccess: {},
  ...rest,
});
