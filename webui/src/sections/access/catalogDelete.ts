import type { Change } from "./edits";
import { lastingAdmins } from "./guard";
import { withoutGone } from "./merge";
import { omit, userOf, type AccessState, type User } from "./model";
import { canSignIn } from "./people";

/** Пользователи каталога, которых удалит удаление вместе с ним. Себя человек не удаляет. */
export const catalogUsers = (s: AccessState, id: string, myId: string) =>
  s.users.filter((u) => u.catalogId === id && u.id !== myId);

/**
 * Удалить каталог. people — кого удалить вместе с ним и с его группами; null — никого, группы остаются обычными.
 * Кого нет в people, тот становится обычным: синхронизация могла привести людей после подтверждения.
 */
export const deleteCatalog =
  (id: string, people: readonly string[] | null): Change =>
  (s) => {
    const dead = new Set(people);
    const groups = new Set(s.groups.filter((g) => g.source?.catalogId === id).map((g) => g.id));
    const plain = (u: User): User => {
      const synced = u.syncedGroupId !== undefined && groups.has(u.syncedGroupId);
      const free = synced ? omit(u, "syncedGroupId") : u;
      return u.catalogId === id ? { ...omit(free, "ldapLink"), catalogId: null } : free;
    };
    return withoutGone({
      ...s,
      catalogs: s.catalogs.filter((c) => c.id !== id),
      groups: people
        ? s.groups.filter((g) => !groups.has(g.id))
        : s.groups.map((g) => (groups.has(g.id) ? { ...g, source: null } : g)),
      users: s.users.filter((u) => !dead.has(u.id)).map(plain),
    });
  };

/** Пароль проверял каталог, своего в системе нет. */
export const withoutPassword = (u: User) => u.hasPassword === false && !u.password;

/** Кто после удаления каталога не войдёт: lost — мог, already — не мог и раньше, noAdmin — войти не сможет ни один администратор. */
export function entryLoss(before: AccessState, after: AccessState, id: string, today: string) {
  const people = before.users.filter((u) => u.catalogId === id);
  const could = people.filter((u) => canSignIn(before, u, today));
  const ids = new Set(people.map((u) => u.id));
  const enters = {
    ...after,
    users: after.users.filter((u) => !(ids.has(u.id) && withoutPassword(u))),
  };
  const lost = could.filter((u) => {
    const then = userOf(enters, u.id);
    return !then || !canSignIn(enters, then, today);
  });
  return {
    lost: lost.length,
    already: people.length - could.length,
    noAdmin: lastingAdmins(before).length > 0 && !lastingAdmins(enters).length,
  };
}
