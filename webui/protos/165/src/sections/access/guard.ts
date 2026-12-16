import { groupsOf, roleOf, userOf, type AccessState, type User } from "./model";
import { isAdmin } from "./people";

/** Администратор без всяких сроков: только такой спасает от самоблокировки. Сервер судит так же. */
function isLastingAdmin(state: AccessState, user: User): boolean {
  const unr = (id: string) => roleOf(state, id)?.global.unr === true;
  if (!user.enabled || user.expiresDate) return false;
  return (
    user.roleIds.some((id) => unr(id) && !user.roleUntil[id]) ||
    groupsOf(state, user.id).some((g) => !g.rolesUntil && g.roleIds.some(unr))
  );
}
export const lastingAdmins = (state: AccessState) => state.users.filter((u) => isLastingAdmin(state, u));

type Lockout = "noAdmin" | "notAdmin" | "self";
/** Чем правка запрёт систему или самого человека. null — не запрёт. */
export function lockout(before: AccessState, after: AccessState, myId: string, today: string): Lockout | null {
  if (lastingAdmins(before).length && !lastingAdmins(after).length) return "noAdmin";
  const was = userOf(before, myId);
  const now = userOf(after, myId);
  if (was && (!now || (was.enabled && !now.enabled))) return "self";
  if (isAdmin(before, was, today) && !isAdmin(after, now, today)) return "notAdmin";
  return null;
}
