import { groupOf, groupsOf, roleOf, type AccessState, type User, type UserGroup } from "./model";
import { NEW_USER } from "./newUserForm";
import { isPast } from "./people";
import type { Forms } from "./wizardStore";

/** С кого копия и что консоль не перенесла. */
export interface CopySource {
  userId: string;
  login: string;
  /** Связь с каталогом не копируется: копия локальная */
  ldap: boolean;
  /** Срок каждой роли: нет — бессрочно */
  roleUntil: Record<string, string>;
  /** Ручные группы, в которых он состоит */
  groupIds: string[];
  /** Имена ролей с прошедшим сроком */
  expired: string[];
  /** Роли и группы с правами администратора: их даёт только администратор */
  admin: string[];
  adminGroups: string[];
  /** Действующие роли, которые давали только группы каталога: копия их не получает. Мастер старого вида поля не знает */
  catalogRoles?: string[];
  /** Срок учётной записи, который уже прошёл */
  accountEnd: string | null;
}
interface Who {
  today: string;
  /** Вошёл администратор */
  admin: boolean;
  login: string;
}

const isBoss = (s: AccessState, roleId: string) => roleOf(s, roleId)?.global.unr === true;
const givesBoss = (s: AccessState, g: UserGroup) => g.roleIds.some((id) => isBoss(s, id));

/** Мастер «Новый пользователь», заполненный с другого: роли, сроки, ручные группы, состояние и лимиты. */
export function copyForm(state: AccessState, user: User, { today, admin, login }: Who): Forms["user"] {
  const expired = user.roleIds.filter((id) => isPast(user.roleUntil[id], today));
  const bosses = user.roleIds.filter((id) => !expired.includes(id) && !admin && isBoss(state, id));
  const roleIds = user.roleIds.filter((id) => roleOf(state, id) && !expired.includes(id) && !bosses.includes(id));
  // Состав группы каталога ведёт каталог
  const manual = groupsOf(state, user.id).filter((g) => !g.source);
  const allowed = manual.filter((g) => admin || !givesBoss(state, g));
  const fromCatalog = rolesVia(
    groupsOf(state, user.id).filter((g) => g.source),
    today,
  );
  const kept = new Set([...roleIds, ...rolesVia(allowed, today)]);
  const lost = fromCatalog.filter((id) => roleOf(state, id) && !kept.has(id));
  const denied = (id: string) => !admin && isBoss(state, id);
  const past = isPast(user.expiresDate, today);
  const nameOf = (id: string) => roleOf(state, id)?.name ?? id;
  return {
    ...NEW_USER,
    login,
    enabled: user.enabled,
    expires: past ? "" : (user.expiresDate ?? ""),
    web: String(user.webSessions),
    mobile: String(user.mobileSessions),
    step: 0,
    touched: false,
    roleIds,
    until: "",
    groupIds: allowed.map((g) => g.id),
    copy: {
      userId: user.id,
      login: user.login,
      ldap: !!user.catalogId,
      roleUntil: Object.fromEntries(
        roleIds.flatMap((id) => (user.roleUntil[id] ? [[id, user.roleUntil[id]] as const] : [])),
      ),
      groupIds: allowed.map((g) => g.id),
      // Роль, которую копия получит от группы или теряет вместе с группой каталога, названа не здесь
      expired: expired.filter((id) => !kept.has(id) && !lost.includes(id)).map(nameOf),
      admin: [...new Set([...bosses, ...lost.filter(denied)])].map(nameOf),
      adminGroups: manual.filter((g) => !allowed.includes(g)).map((g) => g.name),
      catalogRoles: lost.filter((id) => !denied(id)).map(nameOf),
      accountEnd: past ? user.expiresDate : null,
    },
  };
}

/** Что из введённого ещё есть: роль или группу могли удалить, пока мастер был свёрнут. */
export function liveForm(state: AccessState, f: Forms["user"], admin: boolean) {
  const manual = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const g = groupOf(state, id);
      return g && !g.source && (admin || !givesBoss(state, g)) ? [g] : [];
    });
  const offered = manual(f.copy?.groupIds ?? []);
  return {
    roleIds: f.roleIds.filter((id) => roleOf(state, id) && (admin || !isBoss(state, id))),
    /** Группы, которые предлагает копия, и те, что оставили */
    offered,
    groups: offered.filter((g) => f.groupIds?.includes(g.id)),
  };
}

/** Срок каждой роли. Общий срок, если его заполнили, действует на все роли. */
export function roleTerms(roleIds: readonly string[], common: string, own: Readonly<Record<string, string>> = {}) {
  return Object.fromEntries(
    roleIds.flatMap((id) => {
      const until = common || own[id];
      return until ? [[id, until] as const] : [];
    }),
  );
}
/** Роли, которые дают группы: у групп с прошедшим сроком ролей нет. */
export const rolesVia = (groups: readonly UserGroup[], today: string) => [
  ...new Set(groups.flatMap((g) => (isPast(g.rolesUntil, today) ? [] : g.roleIds))),
];
