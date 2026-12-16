import type { Change } from "./edits";
import { withoutGone } from "./merge";
import { omit, type AccessState, type User } from "./model";

/** Пользователи каталога, которых удалит удаление вместе с ним. Себя человек не удаляет. */
export const catalogUsers = (s: AccessState, id: string, myId: string) =>
  s.users.filter((u) => u.catalogId === id && u.id !== myId);

/** Удалить каталог. withPeople — вместе с его пользователями и группами, иначе они становятся обычными. */
export const deleteCatalog =
  (id: string, withPeople: boolean, myId: string): Change =>
  (s) => {
    const dead = new Set(withPeople ? catalogUsers(s, id, myId).map((u) => u.id) : []);
    const groups = new Set(s.groups.filter((g) => g.source?.catalogId === id).map((g) => g.id));
    const plain = (u: User): User => {
      const synced = u.syncedGroupId !== undefined && groups.has(u.syncedGroupId);
      const free = synced ? omit(u, "syncedGroupId") : u;
      return u.catalogId === id ? { ...free, catalogId: null } : free;
    };
    return withoutGone({
      ...s,
      catalogs: s.catalogs.filter((c) => c.id !== id),
      groups: withPeople
        ? s.groups.filter((g) => !groups.has(g.id))
        : s.groups.map((g) => (groups.has(g.id) ? { ...g, source: null } : g)),
      users: s.users.filter((u) => !dead.has(u.id)).map(plain),
    });
  };
