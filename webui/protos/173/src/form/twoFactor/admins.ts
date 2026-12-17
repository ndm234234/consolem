import type { AccessUserWrite, RoleRow, UserGroup } from "../../core/api/gen/contract.schemas";

interface Rights {
  roles: readonly Pick<RoleRow, "id" | "global">[];
  groups: readonly Pick<UserGroup, "memberIds" | "roleIds" | "rolesUntil">[];
}
type Who = Pick<AccessUserWrite, "id" | "roleIds" | "roleUntil">;

/** Роль «Администратор» действует: лично или от группы. 2FA такого пользователя меняет только администратор. */
export function adminsOf({ roles, groups }: Rights, today: string): (user: Who) => boolean {
  const admin = new Set(roles.filter((r) => r.global.unr).map((r) => r.id));
  // День окончания ещё действует
  const lasts = (until: string | null | undefined) => !until || until.slice(0, 10) >= today;
  const byGroup = new Set(
    groups.filter((g) => lasts(g.rolesUntil) && g.roleIds.some((id) => admin.has(id))).flatMap((g) => g.memberIds),
  );
  return (user) => byGroup.has(user.id) || user.roleIds.some((id) => admin.has(id) && lasts(user.roleUntil[id]));
}
