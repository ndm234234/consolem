import { isRecord } from "../../core/draft/draft";
import { equal, isCodes, omit, type AccessState } from "./model";
import { allRoleIds } from "./people";

/** Одно и то же изменили и человек, и кто-то на сервере. */
type OnClash = () => void;
const quiet: OnClash = () => undefined;

/** Трёхсторонняя сверка: что изменил человек — его, остальное — с сервера. */
function merged(base: unknown, mine: unknown, theirs: unknown, onClash: OnClash): unknown {
  if (equal(mine, base) || equal(mine, theirs)) return theirs;
  if (equal(theirs, base)) return mine;
  if (isCodes(mine) && isCodes(theirs)) {
    const was = isCodes(base) ? base : [];
    const removed = new Set(was.filter((x) => !mine.includes(x)));
    const added = mine.filter((x) => !was.includes(x) && !theirs.includes(x));
    return [...theirs.filter((x) => !removed.has(x)), ...added];
  }
  if (isRecord(mine) && isRecord(theirs)) {
    const was = isRecord(base) ? base : {};
    const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)]);
    const entries = [...keys].map((key) => [key, merged(was[key], mine[key], theirs[key], onClash)] as const);
    return Object.fromEntries(entries.filter(([, v]) => v !== undefined));
  }
  onClash();
  return mine;
}

function mergedList<T extends { id: string }>(
  base: readonly T[],
  mine: readonly T[],
  theirs: readonly T[],
  onClash: OnClash,
): T[] {
  const was = new Map(base.map((x) => [x.id, x]));
  const own = new Map(mine.map((x) => [x.id, x]));
  const kept = theirs.flatMap((x) => {
    const b = was.get(x.id);
    const m = own.get(x.id);
    // Я удалил то, что другой тем временем изменил
    if (b && !m && !equal(b, x)) onClash();
    if (!m) return b ? [] : [x];
    return [merged(b, m, x, onClash) as T];
  });
  const fresh = new Set(theirs.map((x) => x.id));
  if (mine.some((x) => was.has(x.id) && !fresh.has(x.id) && !equal(was.get(x.id), x))) onClash();
  // Новые — мои; чего больше нет на сервере, того нет и в черновике
  return [...kept, ...mine.filter((x) => !was.has(x.id) && !fresh.has(x.id))];
}

/**
 * Пользователя удаляли вместе с его ролями или потому, что сняли последние, а на сервере у него появилась другая: он
 * остаётся, и в своих группах тоже. Снятые роли к нему не возвращаются. Не изменилось — та же запись.
 */
function withRehired(base: AccessState, draft: AccessState, fresh: AccessState, onKept: (n: number) => void) {
  const roles = new Set(draft.roles.map((r) => r.id));
  const gone = new Set(base.roles.filter((r) => !roles.has(r.id)).map((r) => r.id));
  const bare = draft.bare ?? {};
  if (!gone.size && !Object.keys(bare).length) return draft;
  const left = new Set(draft.users.map((u) => u.id));
  const now = new Map(fresh.users.map((u) => [u.id, u]));
  const back = base.users.filter((u) => {
    const next = !left.has(u.id) && now.get(u.id);
    if (!next) return false;
    const lost = (id: string) => gone.has(id) || !!bare[u.id]?.includes(id);
    const had = allRoleIds(base, u);
    const asked = !!bare[u.id] || (had.length > 0 && had.every(lost));
    return asked && allRoleIds(fresh, next).some((id) => !lost(id));
  });
  if (!back.length) return draft;
  onKept(back.length);
  const ids = new Set(back.map((u) => u.id));
  const was = new Map(base.groups.map((g) => [g.id, g.memberIds.filter((id) => ids.has(id))]));
  return {
    ...draft,
    users: [
      ...draft.users,
      ...back.map((u) => {
        const taken = bare[u.id];
        if (!taken) return u;
        const roleUntil = Object.fromEntries(Object.entries(u.roleUntil).filter(([id]) => !taken.includes(id)));
        return { ...u, roleIds: u.roleIds.filter((id) => !taken.includes(id)), roleUntil };
      }),
    ],
    groups: draft.groups.map((g) => {
      const members = was.get(g.id) ?? [];
      return members.length ? { ...g, memberIds: [...g.memberIds, ...members] } : g;
    }),
  };
}

/** Черновик поверх свежих прав: правки человека остаются, чужие приходят. */
export function rebase(
  base: AccessState,
  edited: AccessState,
  fresh: AccessState,
  onClash = quiet,
  onKept: (n: number) => void = quiet,
): AccessState {
  if (base === fresh) return edited;
  const draft = withRehired(base, edited, fresh, onKept);
  const users = mergedList(base.users, draft.users, fresh.users, onClash);
  const left = new Set(users.map((u) => u.id));
  const there = new Set(fresh.users.map((u) => u.id));
  const bare = Object.entries(draft.bare ?? {}).filter(([id]) => there.has(id) && !left.has(id));
  const kept = new Set(draft.catalogs.map((c) => c.id));
  const gone = new Set(base.catalogs.filter((c) => !kept.has(c.id)).map((c) => c.id));
  return withoutGone(
    detached(
      {
        ...(bare.length > 0 && { bare: Object.fromEntries(bare) }),
        ...(draft.swapped && { swapped: draft.swapped }),
        roles: mergedList(base.roles, draft.roles, fresh.roles, onClash),
        // Один связь изменил, другой отвязал: без каталога связи не бывает
        users: users.map((u) => (!u.catalogId && u.ldapLink ? omit(u, "ldapLink") : u)),
        groups: mergedList(base.groups, draft.groups, fresh.groups, onClash),
        catalogs: mergedList(base.catalogs, draft.catalogs, fresh.catalogs, onClash),
      },
      gone,
    ),
  );
}
/** Каталог удалён в черновике, а синхронизация тем временем привела из него людей и группы: они становятся обычными. */
function detached(state: AccessState, gone: ReadonlySet<string>): AccessState {
  if (!gone.size) return state;
  return {
    ...state,
    users: state.users.map((u) =>
      u.catalogId && gone.has(u.catalogId) ? { ...omit(u, "ldapLink"), catalogId: null } : u,
    ),
    groups: state.groups.map((g) => (g.source && gone.has(g.source.catalogId) ? { ...g, source: null } : g)),
  };
}

/** Ссылки на роли и людей, которых больше нет. Не изменилось — та же запись. */
export function withoutGone(state: AccessState): AccessState {
  const roles = new Set(state.roles.map((r) => r.id));
  const users = new Set(state.users.map((u) => u.id));
  const known = (ids: string[], all: ReadonlySet<string>) => ids.every((id) => all.has(id));
  return {
    ...state,
    roles: state.roles.map((r) =>
      !r.supervision.roleId || roles.has(r.supervision.roleId)
        ? r
        : { ...r, supervision: { roleId: null, login: false, export: false } },
    ),
    users: state.users.map((u) =>
      known(u.roleIds, roles) && known(Object.keys(u.roleUntil), roles)
        ? u
        : {
            ...u,
            roleIds: u.roleIds.filter((id) => roles.has(id)),
            roleUntil: Object.fromEntries(Object.entries(u.roleUntil).filter(([id]) => roles.has(id))),
          },
    ),
    groups: state.groups.map((g) =>
      known(g.roleIds, roles) && known(g.memberIds, users)
        ? g
        : {
            ...g,
            roleIds: g.roleIds.filter((id) => roles.has(id)),
            memberIds: g.memberIds.filter((id) => users.has(id)),
          },
    ),
    catalogs: state.catalogs.map((c) =>
      known(c.rolesForNewUsers ?? [], roles)
        ? c
        : { ...c, rolesForNewUsers: c.rolesForNewUsers?.filter((id) => roles.has(id)) ?? [] },
    ),
  };
}
