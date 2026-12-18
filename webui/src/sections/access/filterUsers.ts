import { groupsOf, type AccessState, type User } from "./model";
import { isLocked } from "./lock";
import type { TwoFactorScope } from "../../form/twoFactor/scope";
import { activeRoles, allRoleIds, isPast, isSoon, isStale, roleEnd } from "./people";
import { inFilter, type TwoFactorFilter } from "./twoFactorNeed";

/** Состояния, по которым отбирают, — в порядке чипов. */
export const USER_STATES = ["noRoles", "off", "locked", "stale", "expired", "soon", "many"] as const;
type StateId = (typeof USER_STATES)[number];
/** Фильтр списка пользователей. Пустое поле никого не отбирает. */
export interface UserFacets {
  state: "" | StateId;
  role: string;
  source: "" | "local" | "ldap";
  group: string;
  /** Состояние 2FA (прототип 174) */
  tfa: "" | TwoFactorFilter;
  email: string;
  /** Добавлен с — по, включительно */
  from: string;
  to: string;
}
/** От чего считают состояния: сегодня, сейчас и сроки системы. */
export interface Terms {
  today: string;
  now: number;
  staleDays: number;
  soonDays: number;
  /** Кому 2FA обязательна по политике входа; нет — политика не прочитана */
  scope?: TwoFactorScope | undefined;
}
export const NO_FACETS: UserFacets = {
  state: "",
  role: "",
  source: "",
  group: "",
  tfa: "",
  email: "",
  from: "",
  to: "",
};

/** Конец промежутка раньше начала: такой промежуток никого не отбирает. */
export const isTurned = ({ from, to }: UserFacets) => !!from && !!to && from > to;
export const hasPeriod = (f: UserFacets) => (!!f.from || !!f.to) && !isTurned(f);
export const isFiltered = (f: UserFacets) =>
  !!f.state || !!f.role || !!f.source || !!f.group || !!f.tfa || !!f.email.trim() || hasPeriod(f);

/** В этом ли состоянии пользователь. */
function inState(state: AccessState, id: StateId, u: User, { today, now, staleDays, soonDays }: Terms): boolean {
  const ends = () => [u.expiresDate, ...allRoleIds(state, u).map((role) => roleEnd(state, u, role))];
  switch (id) {
    case "noRoles":
      return !activeRoles(state, u, today).length;
    case "off":
      return !u.enabled;
    case "locked":
      return isLocked(u, now);
    case "stale":
      return isStale(u, today, staleDays);
    case "expired":
      return ends().some((d) => isPast(d, today));
    case "soon":
      return ends().some((d) => isSoon(d, today, soonDays));
    case "many":
      return activeRoles(state, u, today).length > 1;
  }
}
/** Подходит ли пользователь под фильтр. Дата добавления неизвестна — под промежуток не подходит. */
export function passes(state: AccessState, f: UserFacets, u: User, terms: Terms): boolean {
  const mail = f.email.trim().toLowerCase();
  const day = u.createdDate?.slice(0, 10);
  return (
    (!f.state || inState(state, f.state, u, terms)) &&
    (!f.role || allRoleIds(state, u).includes(f.role)) &&
    (!f.source || (f.source === "ldap") === !!u.catalogId) &&
    (!f.group || groupsOf(state, u.id).some((g) => g.id === f.group)) &&
    (!f.tfa || inFilter(f.tfa, state, u, terms.today, terms.scope)) &&
    (!mail || u.email.toLowerCase().includes(mail)) &&
    (!hasPeriod(f) || (!!day && (!f.from || day >= f.from) && (!f.to || day <= f.to)))
  );
}

export const SORTS = ["login", "name", "email", "source", "created", "lastLogin"] as const;
type SortId = (typeof SORTS)[number];
export interface Sort {
  by: SortId;
  desc: boolean;
}
/** Щелчок по заголовку: по возрастанию → по убыванию → обычный порядок. */
export const nextSort = (now: Sort | null, by: SortId): Sort | null =>
  now?.by !== by ? { by, desc: false } : now.desc ? null : { by, desc: true };

/** Порядок строк; пустые — в конце при любом направлении. */
export function bySort(
  { by, desc }: Sort,
  compare: (a: string, b: string) => number,
  sourceOf: (u: User) => string,
): (a: User, b: User) => number {
  const value: Record<SortId, (u: User) => string | null | undefined> = {
    login: (u) => u.login,
    name: (u) => u.name,
    email: (u) => u.email,
    source: sourceOf,
    created: (u) => u.createdDate,
    lastLogin: (u) => u.lastLoginDate,
  };
  return (a, b) => {
    const [x, y] = [value[by](a), value[by](b)];
    if (!x || !y) return Number(!x) - Number(!y);
    return compare(x, y) * (desc ? -1 : 1);
  };
}
