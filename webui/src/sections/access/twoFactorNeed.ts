import type { TwoFactorScope } from "../../form/twoFactor/scope";
import type { AccessRole, AccessState, User } from "./model";
import { allRoleIds, isPast, roleEnd } from "./people";
import { roleOf } from "./model";

/** Требование 2FA у пользователя и откуда оно. */
export interface TwoFactorNeed {
  required: boolean;
  /** Опция системы: сильнее роли и карточки */
  system: "admins" | "all" | null;
  /** Действующие роли, которые требуют 2FA */
  roles: readonly AccessRole[];
}
/** Хватает одного требования: системы, карточки или любой действующей роли. «Не требовать» снимает только роли. */
export function needOf(
  state: AccessState,
  user: User,
  today: string,
  scope: TwoFactorScope | undefined = "off",
): TwoFactorNeed {
  // Выключенный пользователь войти не может, но требование у него то же: включат — начнёт действовать
  const mine = allRoleIds(state, user).flatMap((id) => {
    const role = roleOf(state, id);
    return role && !isPast(roleEnd(state, user, id), today) ? [role] : [];
  });
  const system = scope === "all" ? "all" : scope === "admins" && mine.some((r) => r.global.unr) ? "admins" : null;
  const roles = mine.filter((r) => r.twoFactorRequired);
  const own = user.twoFactorRule;
  return { system, roles, required: system !== null || own === "required" || (own !== "exempt" && roles.length > 0) };
}

/** on — ключ есть; wait — требуют, ключа ещё нет; off — не требуют и ключа нет; unknown — сервер не называет. */
export type TwoFactorState = "on" | "wait" | "off" | "unknown";
export const stateOf = (user: User, need: TwoFactorNeed): TwoFactorState =>
  user.twoFactorEnabled ? "on" : need.required ? "wait" : user.twoFactorEnabled === undefined ? "unknown" : "off";

/** Освобождён от требования роли, и это действует. */
export const isExempt = (user: User, need: TwoFactorNeed) =>
  user.twoFactorRule === "exempt" && need.roles.length > 0 && !need.required;

/** Отборы списка: пользователь с известным состоянием — ровно в одном; неизвестное («—») — ни в одном. */
export const TFA_FILTERS = ["on", "wait", "off", "exempt"] as const;
export type TwoFactorFilter = (typeof TFA_FILTERS)[number];
export function inFilter(
  filter: TwoFactorFilter,
  state: AccessState,
  user: User,
  today: string,
  scope: TwoFactorScope | undefined,
): boolean {
  const need = needOf(state, user, today, scope);
  const at = stateOf(user, need);
  return filter === "exempt"
    ? at === "off" && isExempt(user, need)
    : at === filter && !(at === "off" && isExempt(user, need));
}
