import type { CatalogLink, CatalogUser } from "../../core/api/gen/contract.schemas";
import { ownersIn, sameLink, splitGone, type KeptWhy } from "./catalogLink";
import { linkOf } from "./logins";
import { equal, userOf, type AccessState, type User } from "./model";
import { allRoleIds } from "./people";

export interface RoleSync {
  /** Кого нет в системе: получат роль */
  add: CatalogUser[];
  /** У кого логин или DN в каталоге сменились или связь не записана */
  refresh: { user: User; link: CatalogLink }[];
  /** Логин занят другим пользователем или записью этого же каталога: консоль их не заводит */
  taken: CatalogUser[];
  /** Есть в системе, но этой роли у них нет */
  other: User[];
  /** Каталог их больше не возвращает */
  gone: User[];
  /** Их тоже, но удалять нельзя */
  kept: { user: User; why: KeptWhy }[];
}
/**
 * Что изменит синхронизация роли с каталогом. entries — каталог, прочитанный до конца и без ошибок; seen — права, какими
 * они были, когда его начали читать: кто пришёл или сменил связь позже, о том это чтение не судит.
 */
export function roleSync(
  s: AccessState,
  roleId: string,
  catalogId: string,
  entries: readonly CatalogUser[],
  myId: string,
  seen: AccessState = s,
): RoleSync {
  const owner = ownersIn(s, catalogId);
  const logins = new Set(s.users.map((u) => u.login.toLowerCase()));
  const out: RoleSync = { add: [], refresh: [], taken: [], other: [], gone: [], kept: [] };
  const met = new Set<string>();
  for (const entry of entries) {
    const user = owner(entry);
    if (!user) {
      const login = entry.login.toLowerCase();
      (logins.has(login) ? out.taken : out.add).push(entry);
      logins.add(login);
      continue;
    }
    met.add(user.id);
    const link = { login: entry.login, dn: entry.dn };
    // Свою связь и связь встроенного сервер от консоли не принимает: их обновит синхронизация каталога
    const guarded = user.id === myId || user.builtin;
    if (!guarded && (!user.ldapLink || !equal(linkOf(user), link))) out.refresh.push({ user, link });
    if (!allRoleIds(s, user).includes(roleId)) out.other.push(user);
  }
  // Пустой ответ — не повод удалить всех
  if (!entries.length) return out;
  const { doomed, kept } = splitGone(
    s,
    s.users.filter((u) => u.catalogId === catalogId && !met.has(u.id) && sameLink(userOf(seen, u.id), u)),
    myId,
  );
  return { ...out, gone: doomed, kept };
}
