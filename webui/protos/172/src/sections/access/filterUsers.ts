import { groupsOf, type AccessState, type User } from "./model";
import { allRoleIds } from "./people";

/** Фильтр списка пользователей. Пустое поле никого не отбирает. */
export interface UserFacets {
  role: string;
  source: "" | "local" | "ldap";
  group: string;
  email: string;
  /** Добавлен с — по, включительно */
  from: string;
  to: string;
}
export const NO_FACETS: UserFacets = { role: "", source: "", group: "", email: "", from: "", to: "" };

/** Конец промежутка раньше начала: такой промежуток никого не отбирает. */
export const isTurned = ({ from, to }: UserFacets) => !!from && !!to && from > to;
export const hasPeriod = (f: UserFacets) => (!!f.from || !!f.to) && !isTurned(f);
export const isFiltered = (f: UserFacets) => !!f.role || !!f.source || !!f.group || !!f.email.trim() || hasPeriod(f);

/** Подходит ли пользователь под фильтр. Дата добавления неизвестна — под промежуток не подходит. */
export function passes(state: AccessState, f: UserFacets, u: User): boolean {
  const mail = f.email.trim().toLowerCase();
  const day = u.createdDate?.slice(0, 10);
  return (
    (!f.role || allRoleIds(state, u).includes(f.role)) &&
    (!f.source || (f.source === "ldap") === !!u.catalogId) &&
    (!f.group || groupsOf(state, u.id).some((g) => g.id === f.group)) &&
    (!mail || u.email.toLowerCase().includes(mail)) &&
    (!hasPeriod(f) || (!!day && (!f.from || day >= f.from) && (!f.to || day <= f.to)))
  );
}

export const SORTS = ["login", "name", "email", "source", "created", "lastLogin"] as const;
export type SortId = (typeof SORTS)[number];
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
