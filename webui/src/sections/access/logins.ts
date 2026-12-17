import type { CatalogLink } from "../../core/api/gen/contract.schemas";
import type { AccessState, User } from "./model";

const lower = (s: string) => s.toLowerCase();
/** Под какой записью каталога входит пользователь. Связь не названа — логин в каталоге такой же. */
export const linkOf = (u: User): CatalogLink => u.ldapLink ?? { login: u.login, dn: "" };
/**
 * Логин каталога → кто под ним входит или у кого такой же логин в системе. null — логин в системе занят, но его хозяин
 * входит под другой записью этого каталога: это другой человек.
 */
export function knownLogins(s: AccessState, catalogId: string) {
  const inside = (u: User) => u.catalogId === catalogId;
  const known = new Map<string, string | null>(s.users.map((u) => [lower(u.login), inside(u) ? null : u.id]));
  for (const u of s.users) if (inside(u)) known.set(lower(linkOf(u).login), u.id);
  return (login: string) => known.get(lower(login));
}
