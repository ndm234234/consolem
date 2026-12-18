import type { AccessCellWrite, AccessChange } from "../../core/api/gen/contract.schemas";
import { allRoleIds, holders, roleEnd, USERS_RIGHT } from "./people";
import { equal, omit, type AccessRole, type AccessState, type User } from "./model";

/** Пары «было — стало» одного перечня. */
export function pairs<T extends { id: string }>(from: readonly T[], to: readonly T[]) {
  const was = new Map(from.map((x) => [x.id, x]));
  const now = new Set(to.map((x) => x.id));
  return {
    added: to.filter((x) => !was.has(x.id)),
    changed: to.flatMap((x) => {
      const old = was.get(x.id);
      return old && old !== x && !equal(old, x) ? [{ from: old, to: x }] : [];
    }),
    removed: from.filter((x) => !now.has(x.id)),
  };
}
/** Добавленные и изменённые. */
export function editedIds(from: readonly { id: string }[], to: readonly { id: string }[]): ReadonlySet<string> {
  const { added, changed } = pairs(from, to);
  return new Set([...added, ...changed.map((c) => c.to)].map((x) => x.id));
}
/** Роли, у которых изменились права или те, кому они назначены. */
export function editedRoles(from: AccessState, to: AccessState): ReadonlySet<string> {
  const ids = new Set(editedIds(from.roles, to.roles));
  if (from.users === to.users && from.groups === to.groups) return ids;
  const who = (state: AccessState, id: string) => holders(state, id).map((u) => [u.id, roleEnd(state, u, id)]);
  for (const { id } of to.roles) if (!equal(who(from, id), who(to, id))) ids.add(id);
  return ids;
}
/** Люди, у которых изменилась учётная запись или роли, в том числе роли от групп. */
export function editedUsers(from: AccessState, to: AccessState): ReadonlySet<string> {
  const ids = new Set(editedIds(from.users, to.users));
  if (from.groups === to.groups) return ids;
  const roles = (state: AccessState, user: User) =>
    allRoleIds(state, user)
      .sort()
      .map((id) => [id, roleEnd(state, user, id)]);
  const was = new Map(from.users.map((u) => [u.id, u]));
  for (const user of to.users) {
    const old = was.get(user.id);
    if (old && !equal(roles(from, old), roles(to, user))) ids.add(user.id);
  }
  return ids;
}
export const isChanged = (from: AccessState, to: AccessState) =>
  from !== to &&
  (["roles", "users", "groups", "catalogs"] as const).some((part) => {
    const { added, changed, removed } = pairs<{ id: string }>(from[part], to[part]);
    return added.length + changed.length + removed.length > 0;
  });

// Без accessUserRights отдельного выбора нет: управление правами следует за функцией
function roleValue(role: AccessRole, ownRights: boolean) {
  const rest = omit(role, "objectAccess", "spread");
  const ur = rest.global.feat.includes(USERS_RIGHT) ? ("ALL" as const) : ("NO" as const);
  const global = ownRights || rest.global.unr ? rest.global : { ...rest.global, ur };
  return { ...rest, global, objectAccessCount: Object.keys(role.objectAccess).length };
}
// Это ведёт сервер. Нет требования 2FA, а у сервера оно было — снимаем явно: запрос без поля его оставляет (0.99.0)
const userValue = (user: User, was?: User): User => {
  const value = omit(user, "hasPassword", "passwordByAdmin", "lockedUntil", "loginInvalid");
  return was?.twoFactorRule && !user.twoFactorRule ? { ...value, twoFactorRule: null } : value;
};

/** Черновик → изменения для POST /access/apply: сначала роли, потом исключения, люди, группы, каталоги. */
export function changesOf(from: AccessState, to: AccessState, ownRights: boolean): AccessChange[] {
  const roles: AccessChange[] = [];
  const objects: AccessChange[] = [];
  const objectChanges = (id: string, was: AccessRole["objectAccess"], now: AccessRole["objectAccess"]) => {
    // Порядок старой: сначала то, что есть в черновике, затем снятое
    for (const objectId of new Set([...Object.keys(now), ...Object.keys(was)]))
      if (!equal(was[objectId], now[objectId]))
        objects.push({ kind: "roleObject", id, op: "set", value: { objectId, levels: now[objectId] ?? null } });
  };
  const r = pairs(from.roles, to.roles);
  for (const x of r.added) {
    roles.push({ kind: "role", id: x.id, op: "set", value: roleValue(x, ownRights) });
    objectChanges(x.id, {}, x.objectAccess);
  }
  for (const { from: a, to: b } of r.changed) {
    // Снятое требование 2FA — явно false: запрос без поля его оставляет (0.99.0)
    const value = {
      ...roleValue(b, ownRights),
      ...(a.twoFactorRequired && !b.twoFactorRequired && { twoFactorRequired: false }),
    };
    // Одни исключения идут своими строками, запись роли для них не нужна
    if (!equal({ ...roleValue(a, ownRights), objectAccessCount: 0 }, { ...value, objectAccessCount: 0 }))
      roles.push({ kind: "role", id: b.id, op: "set", value });
    objectChanges(b.id, a.objectAccess, b.objectAccess);
  }
  for (const x of r.removed) roles.push({ kind: "role", id: x.id, op: "delete" });

  function list<T extends { id: string }>(
    kind: "user" | "group" | "catalog",
    was: readonly T[],
    now: readonly T[],
    value: (x: T) => AccessChange["value"],
  ): AccessChange[] {
    const { added, changed, removed } = pairs(was, now);
    return [
      ...[...added, ...changed.map((c) => c.to)].map((x): AccessChange => ({
        kind,
        id: x.id,
        op: "set",
        value: value(x) ?? null,
      })),
      ...removed.map((x): AccessChange => ({ kind, id: x.id, op: "delete" })),
    ];
  }
  return [
    ...roles,
    ...objects,
    ...list("user", from.users, to.users, (u) =>
      userValue(
        u,
        from.users.find((x) => x.id === u.id),
      ),
    ),
    ...list("group", from.groups, to.groups, (g) => g),
    ...list("catalog", from.catalogs, to.catalogs, (c) => c),
  ];
}

export interface Cell {
  /** Папка или объект */
  key: string;
  cls: string;
  from: string | null;
  to: string | null;
}
/** Какие ячейки прав изменились. */
/** editedFirst — порядок плана старой: сначала то, что есть в черновике, затем снятое. */
export function cellsOf(was: AccessRole["folderAccess"], now: AccessRole["folderAccess"], editedFirst = false): Cell[] {
  const keys = editedFirst ? [...Object.keys(now), ...Object.keys(was)] : [...Object.keys(was), ...Object.keys(now)];
  return [...new Set(keys)].flatMap((key) =>
    [...new Set([...Object.keys(was[key] ?? {}), ...Object.keys(now[key] ?? {})])].flatMap((cls) => {
      const from = was[key]?.[cls] ?? null;
      const to = now[key]?.[cls] ?? null;
      return from === to ? [] : [{ key, cls, from, to }];
    }),
  );
}
export function cellHistoryOf(from: AccessState, to: AccessState): AccessCellWrite[] {
  const { added, changed } = pairs(from.roles, to.roles);
  const all = [
    ...added.map((r) => ({ was: { folders: {}, objects: {} }, now: r })),
    ...changed.map((c) => ({ was: { folders: c.from.folderAccess, objects: c.from.objectAccess }, now: c.to })),
  ];
  // Как в старой: последняя ячейка — первой, как и записи истории
  return all
    .flatMap(({ was, now }) =>
      [...cellsOf(was.folders, now.folderAccess), ...cellsOf(was.objects, now.objectAccess)].map(
        ({ key, cls, from: f, to: t }) => ({
          roleId: now.id,
          key,
          field: cls,
          from: f,
          to: t,
        }),
      ),
    )
    .reverse();
}
