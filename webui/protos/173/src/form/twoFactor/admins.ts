import type { AccessUserWrite, RoleRow, UserGroup } from "../../core/api/gen/contract.schemas";

interface Rights {
  roles: readonly Pick<RoleRow, "id" | "global">[];
  groups: readonly Pick<UserGroup, "memberIds" | "roleIds" | "rolesUntil">[];
}
type Who = Pick<AccessUserWrite, "id" | "roleIds" | "roleUntil">;

/** Роль «Администратор» действует: лично или от группы. Вход по коду такого пользователя меняет только администратор. */
export function holdsAdmin({ roles, groups }: Rights, user: Who, today: string): boolean {
  const admin = new Set(roles.filter((r) => r.global.unr).map((r) => r.id));
  // День окончания ещё действует
  const lasts = (until: string | null | undefined) => !until || until.slice(0, 10) >= today;
  return (
    user.roleIds.some((id) => admin.has(id) && lasts(user.roleUntil[id])) ||
    groups.some((g) => g.memberIds.includes(user.id) && lasts(g.rolesUntil) && g.roleIds.some((id) => admin.has(id)))
  );
}
