import type { CatalogLink, CatalogUser } from "../../core/api/gen/contract.schemas";
import { modeOf } from "./catalogModes";
import { newUser, type Change } from "./edits";
import { lastingAdmins } from "./guard";
import { linkOf } from "./logins";
import { catalogOf, equal, omit, roleOf, userOf, type AccessState, type Catalog, type User } from "./model";
import { allRoleIds } from "./people";

/** Запись каталога: логин, имя и DN. */
export type Entry = Pick<CatalogUser, "login" | "name" | "dn">;

const lower = (s: string) => s.toLowerCase();
/** Входит под той же записью каталога, что и раньше; локальный — локальным и остался. Логин или DN каталог мог сменить. */
export function sameEntry(a: User, b: User) {
  if ((a.catalogId ?? null) !== (b.catalogId ?? null)) return false;
  const [was, now] = [linkOf(a), linkOf(b)];
  return !b.catalogId || lower(was.login) === lower(now.login) || (!!now.dn && lower(was.dn) === lower(now.dn));
}
/** Связь никто не трогал. */
export const sameLink = (was: User | undefined, now: User) =>
  !!was && (was.catalogId ?? null) === (now.catalogId ?? null) && equal(was.ldapLink, now.ldapLink);

/** Чья запись каталога: сначала по DN, потом по логину — запись в каталоге могли перенести. */
export function ownersIn(s: AccessState, catalogId: string) {
  const users = s.users.filter((u) => u.catalogId === catalogId);
  const byDn = new Map(users.flatMap((u) => (u.ldapLink?.dn ? [[lower(u.ldapLink.dn), u] as const] : [])));
  const byLogin = new Map(users.map((u) => [lower(linkOf(u).login), u]));
  return (e: Pick<Entry, "login" | "dn">) => byDn.get(lower(e.dn)) ?? byLogin.get(lower(e.login));
}
/** Роли, которые каталог даёт новому пользователю лично. В режиме «Группы» их нет. */
export const ownRolesOf = (s: AccessState, catalog: Catalog): string[] =>
  modeOf(catalog) === "groups" ? [] : (catalog.rolesForNewUsers ?? []).filter((id) => roleOf(s, id));

/** Подключённые группы каталога, в которых запись состоит. */
export const groupsWith = (s: AccessState, catalog: Catalog, login: string) =>
  s.groups.filter(
    (g) =>
      g.source?.catalogId === catalog.id &&
      catalog.entries.some((e) => e.dn === g.source?.dn && e.logins.some((x) => lower(x) === lower(login))),
  );
/** Что получит новый пользователь из каталога: личные роли и роли групп. */
export const catalogRoles = (s: AccessState, catalog: Catalog, login: string): string[] => [
  ...new Set([...ownRolesOf(s, catalog), ...groupsWith(s, catalog, login).flatMap((g) => g.roleIds)]),
];

/** Ввести людей в подключённые группы каталога по логинам: пользователь → его логин в каталоге. */
function joined(s: AccessState, catalogId: string, people: ReadonlyMap<string, string>): AccessState {
  const catalog = catalogOf(s, catalogId);
  if (!catalog) return s;
  const logins = new Map(catalog.entries.map((e) => [e.dn, new Set(e.logins.map(lower))]));
  return {
    ...s,
    groups: s.groups.map((g) => {
      const inside = g.source?.catalogId === catalogId ? logins.get(g.source.dn) : undefined;
      const came = inside ? [...people].filter(([, login]) => inside.has(lower(login))).map(([id]) => id) : [];
      return came.some((id) => !g.memberIds.includes(id))
        ? { ...g, memberIds: [...new Set([...g.memberIds, ...came])] }
        : g;
    }),
  };
}
/** Вывести человека из групп каталога: их состав даёт каталог. */
const left = (s: AccessState, catalogId: string | null | undefined, userId: string): AccessState =>
  catalogId
    ? {
        ...s,
        groups: s.groups.map((g) =>
          g.source?.catalogId === catalogId && g.memberIds.includes(userId)
            ? { ...g, memberIds: g.memberIds.filter((id) => id !== userId) }
            : g,
        ),
      }
    : s;
const patched = (s: AccessState, id: string, patch: (u: User) => User): AccessState => ({
  ...s,
  users: s.users.map((u) => (u.id === id ? patch(u) : u)),
});

/** Связать с записью каталога. Пароль системы больше не действует, имя приходит из каталога. */
export const linkUser =
  (id: string, catalogId: string, entry: Entry, replaceRoles: boolean): Change =>
  (s) => {
    const catalog = catalogOf(s, catalogId);
    const before = userOf(s, id);
    if (!catalog || !before) return s;
    const given = ownRolesOf(s, catalog);
    const linked = patched(left(s, before.catalogId, id), id, (u) => ({
      ...omit(u, "password", "oldPassword", "mustChangePassword", "syncedGroupId"),
      name: entry.name || u.name,
      catalogId,
      ldapLink: { login: entry.login, dn: entry.dn },
      ...(replaceRoles && { roleIds: given, roleUntil: {} }),
    }));
    const next = joined(linked, catalogId, new Map([[id, entry.login]]));
    if (!replaceRoles) return next;
    // Заменили дважды — до связи роли были те, что и в первый раз
    const { roleIds, roleUntil } = s.swapped?.[id] ?? before;
    return { ...next, swapped: { ...s.swapped, [id]: { roleIds, roleUntil, given } } };
  };

/** Отвязать: пользователь входит с новым паролем и выходит из групп каталога. */
export const unlinkUser =
  (id: string, password: string, mustChange: boolean): Change =>
  (s) =>
    patched(left(s, userOf(s, id)?.catalogId, id), id, (u) => ({
      ...omit(u, "ldapLink", "syncedGroupId"),
      catalogId: null,
      password,
      ...(mustChange && { mustChangePassword: true }),
    }));

/** Связь ещё только в черновике: на сервере у пользователя другая или её нет. */
export const isLinkDraft = (server: AccessState, u: User) => {
  const was = userOf(server, u.id);
  return !!was && !!u.catalogId && (was.catalogId !== u.catalogId || !equal(was.ldapLink, u.ldapLink));
};
/** Вернуть связь, вход, имя и группы каталога такими, как на сервере, а роли — какими они были до замены. */
export const cancelLink =
  (server: AccessState, id: string): Change =>
  (s) => {
    const was = userOf(server, id);
    const now = userOf(s, id);
    if (!was || !now) return s;
    const { [id]: swap, ...swapped } = s.swapped ?? {};
    const given = new Set(swap?.given);
    // Роли, которые дали уже после замены, остаются
    const roleIds = swap && [...new Set([...swap.roleIds, ...now.roleIds.filter((r) => !given.has(r))])];
    const inside = new Set(
      server.groups.filter((g) => g.source?.catalogId === was.catalogId && g.memberIds.includes(id)).map((g) => g.id),
    );
    const back = patched(left(s, now.catalogId, id), id, (u) => ({
      ...omit(u, "ldapLink", "syncedGroupId"),
      name: was.name,
      catalogId: was.catalogId,
      ...(was.ldapLink && { ldapLink: was.ldapLink }),
      ...(was.syncedGroupId !== undefined && { syncedGroupId: was.syncedGroupId }),
      ...(was.mustChangePassword !== undefined && { mustChangePassword: was.mustChangePassword }),
      ...(roleIds && {
        roleIds: roleIds.filter((r) => roleOf(s, r)),
        roleUntil: Object.fromEntries(
          Object.entries({ ...now.roleUntil, ...swap.roleUntil }).filter(([r]) => roleOf(s, r)),
        ),
      }),
    }));
    return {
      ...back,
      swapped,
      groups: back.groups.map((g) =>
        inside.has(g.id) && !g.memberIds.includes(id) ? { ...g, memberIds: [...g.memberIds, id] } : g,
      ),
    };
  };

/** Завести людей каталога с этими личными ролями: логин в системе — как в каталоге. */
export const addFromCatalog =
  (catalogId: string, entries: readonly Entry[], roleIds: readonly string[], today: string): Change =>
  (s) => {
    const owner = ownersIn(s, catalogId);
    const taken = new Set(s.users.map((u) => lower(u.login)));
    const made = entries
      .filter((e) => {
        if (owner(e) || taken.has(lower(e.login))) return false;
        taken.add(lower(e.login));
        return true;
      })
      .map((e) =>
        newUser(e.login, {
          name: e.name || e.login,
          catalogId,
          ldapLink: { login: e.login, dn: e.dn },
          roleIds: [...roleIds],
          createdDate: today,
        }),
      );
    return joined({ ...s, users: [...s.users, ...made] }, catalogId, new Map(made.map((u) => [u.id, linkOf(u).login])));
  };
/** Один новый пользователь из каталога: он входит и в группы каталога. */
export const addLinkedUser =
  (user: User): Change =>
  (s) => {
    const next = { ...s, users: [...s.users, user] };
    return user.catalogId ? joined(next, user.catalogId, new Map([[user.id, linkOf(user).login]])) : next;
  };
/** Записать людям логин и DN, которые каталог называет сейчас. */
export const refreshLinks =
  (fresh: ReadonlyMap<string, CatalogLink>): Change =>
  (s) => ({
    ...s,
    users: s.users.map((u) => {
      const link = fresh.get(u.id);
      return link && u.catalogId ? { ...u, ldapLink: { login: link.login, dn: link.dn } } : u;
    }),
  });

/** Роли, с которыми человек останется после правки. */
export const rolesAfter = (s: AccessState, id: string): string[] => {
  const user = userOf(s, id);
  return user ? allRoleIds(s, user) : [];
};

/** После отсчёта: удалить из черновика тех, чью связь за это время не тронули. Вернёт, кого удалит. */
export function stillGone(s: AccessState, asked: readonly User[], myId: string): User[] {
  const left = asked.flatMap((was) => {
    const now = userOf(s, was.id);
    return now && sameLink(was, now) ? [now] : [];
  });
  return splitGone(s, left, myId).doomed;
}

export type KeptWhy = "self" | "builtin" | "lastAdmin";
/** Кого нельзя удалить вместе с исчезнувшими из каталога. Сервер при синхронизации судит так же. */
export function splitGone(s: AccessState, gone: readonly User[], myId: string) {
  const kept: { user: User; why: KeptWhy }[] = [];
  const doomed: User[] = [];
  for (const user of gone)
    if (user.id === myId) kept.push({ user, why: "self" });
    else if (user.builtin) kept.push({ user, why: "builtin" });
    else doomed.push(user);
  const ids = new Set(doomed.map((u) => u.id));
  const admins = lastingAdmins(s);
  const last = admins.length > 0 && admins.every((u) => ids.has(u.id)) ? admins[0] : undefined;
  if (last) kept.push({ user: last, why: "lastAdmin" });
  return { kept, doomed: doomed.filter((u) => u !== last) };
}
