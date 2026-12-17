import type { CatalogLink, CatalogUser } from "../../core/api/gen/contract.schemas";
import { linkOf, ownersIn, splitGone, type KeptWhy } from "./catalogLink";
import { equal, type AccessState, type User } from "./model";
import { allRoleIds } from "./people";

export interface RoleSync {
  /** Кого нет в системе: получат роль */
  add: CatalogUser[];
  /** У кого логин или DN в каталоге сменились или связь не записана */
  refresh: { user: User; link: CatalogLink }[];
  /** Логин занят другим пользователем: консоль его не меняет */
  taken: { entry: CatalogUser; user: User }[];
  /** Есть в системе, но этой роли у них нет */
  other: User[];
  /** Каталог их больше не возвращает */
  gone: User[];
  /** Их тоже, но удалять нельзя */
  kept: { user: User; why: KeptWhy }[];
}
/** Что изменит синхронизация роли с каталогом. entries — каталог, прочитанный до конца и без ошибок. */
export function roleSync(
  s: AccessState,
  roleId: string,
  catalogId: string,
  entries: readonly CatalogUser[],
  myId: string,
): RoleSync {
  const owner = ownersIn(s, catalogId);
  const byLogin = new Map(s.users.map((u) => [u.login.toLowerCase(), u]));
  const out: RoleSync = { add: [], refresh: [], taken: [], other: [], gone: [], kept: [] };
  const met = new Set<string>();
  for (const entry of entries) {
    const user = owner(entry);
    if (!user) {
      const same = byLogin.get(entry.login.toLowerCase());
      if (same) out.taken.push({ entry, user: same });
      else out.add.push(entry);
      continue;
    }
    met.add(user.id);
    const link = { login: entry.login, dn: entry.dn };
    if (!user.ldapLink || !equal(linkOf(user), link)) out.refresh.push({ user, link });
    if (!allRoleIds(s, user).includes(roleId)) out.other.push(user);
  }
  // Пустой ответ — не повод удалить всех
  if (!entries.length) return out;
  const { doomed, kept } = splitGone(
    s,
    s.users.filter((u) => u.catalogId === catalogId && !met.has(u.id)),
    myId,
  );
  return { ...out, gone: doomed, kept };
}
