import { groupsOf, roleOf, type AccessRole, type AccessState, type User } from "./model";

const DAY = 86_400_000;
/** Дней от сегодня до даты «ГГГГ-ММ-ДД»: сегодня — 0, вчера — −1. */
export const daysTo = (date: string, today: string) =>
  Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / DAY);
/** Срок прошёл. День окончания ещё действует. */
export const isPast = (date: string | null | undefined, today: string) => !!date && daysTo(date, today) < 0;
export const isSoon = (date: string | null | undefined, today: string, days: number) =>
  !!date && daysTo(date, today) >= 0 && daysTo(date, today) <= days;
/** Дата через n дней. */
export const dateIn = (n: number, today: string) => new Date(Date.parse(today) + n * DAY).toISOString().slice(0, 10);

export interface RoleSource {
  roleId: string;
  /** Группа, от которой роль; null — назначена лично */
  via: string | null;
  /** Группы, которые дают эту же роль ещё раз */
  alsoVia: string[];
}
/** Роли человека и откуда они: сначала личные, потом от групп. */
export function roleSources(state: AccessState, user: User): RoleSource[] {
  const list: RoleSource[] = user.roleIds.map((roleId) => ({ roleId, via: null, alsoVia: [] }));
  for (const g of groupsOf(state, user.id))
    for (const roleId of g.roleIds) {
      const had = list.find((x) => x.roleId === roleId);
      if (had) had.alsoVia.push(g.id);
      else list.push({ roleId, via: g.id, alsoVia: [] });
    }
  return list;
}
export const allRoleIds = (state: AccessState, user: User) => [
  ...new Set([...user.roleIds, ...groupsOf(state, user.id).flatMap((g) => g.roleIds)]),
];

/** До какого дня действует роль: самый поздний срок из личного и групповых. null — бессрочно. */
export function roleEnd(state: AccessState, user: User, roleId: string): string | null {
  const ends = groupsOf(state, user.id)
    .filter((g) => g.roleIds.includes(roleId))
    .map((g) => g.rolesUntil ?? "");
  if (user.roleIds.includes(roleId)) ends.push(user.roleUntil[roleId] ?? "");
  return !ends.length || ends.includes("") ? null : ends.reduce((a, b) => (a > b ? a : b));
}
/** Может входить: включён, срок учётной записи не прошёл. */
export const isActive = (user: User, today: string) => user.enabled && !isPast(user.expiresDate, today);

/** Действующие роли. У выключенного и просроченного их нет. */
export function activeRoles(state: AccessState, user: User, today: string): AccessRole[] {
  if (!isActive(user, today)) return [];
  return allRoleIds(state, user).flatMap((id) => {
    const role = roleOf(state, id);
    return role && !isPast(roleEnd(state, user, id), today) ? [role] : [];
  });
}
export const holders = (state: AccessState, roleId: string) =>
  state.users.filter((u) => allRoleIds(state, u).includes(roleId));
export const activeHolders = (state: AccessState, roleId: string, today: string) =>
  holders(state, roleId).filter((u) => isActive(u, today) && !isPast(roleEnd(state, u, roleId), today));

export const LOGIN_RIGHT = "WEB_UI_LOGIN";
export const USERS_RIGHT = "USERS_RIGHTS_SETUP";
export const letsIn = ({ global }: AccessRole) => global.unr || global.feat.includes(LOGIN_RIGHT);
export const isEmptyRole = ({ global }: AccessRole) => !global.unr && !global.feat.length;
export const canSignIn = (state: AccessState, user: User, today: string) =>
  activeRoles(state, user, today).some(letsIn);
export const isAdmin = (state: AccessState, user: User | undefined, today: string) =>
  !!user && activeRoles(state, user, today).some((r) => r.global.unr);
/** Управляет людьми и их ключами. */
export const managesUsers = (state: AccessState, user: User | undefined, today: string) =>
  !!user && activeRoles(state, user, today).some((r) => r.global.unr || r.global.feat.includes(USERS_RIGHT));
/** Давно не входил; кто не входил ни разу — давно создан. */
export function isStale(user: User, today: string, staleDays: number): boolean {
  const since = user.lastLoginDate ?? user.createdDate;
  return !since || -daysTo(since, today) >= staleDays;
}
