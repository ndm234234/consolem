import { isRecord } from "../../core/draft/draft";
import type { AccessUserWrite, CatalogWrite, Role, RoleRow, UserGroup } from "../../core/api/gen/contract.schemas";
import type { TwoFactorRule } from "../../form/twoFactor/stub";

/** twoFactorRule — поле прототипа 174: в контракте его ещё нет */
export type User = AccessUserWrite & { twoFactorRule?: TwoFactorRule | undefined };
/** Роль вместе с исключениями на объекты. */
export type AccessRole = Omit<RoleRow, "objectAccessCount"> &
  Pick<Role, "objectAccess"> & {
    /** Роль требует 2FA: поле прототипа 174 */
    twoFactorRequired?: boolean | undefined;
  };
/** Каталог в черновике: новый пароль живёт только здесь, сервер его не отдаёт. */
export type Catalog = CatalogWrite;
export type { UserGroup };
/** Класс доступа → уровень. */
export type Levels = Readonly<Record<string, string>>;

/** Права целиком: то, что на сервере, или черновик. */
export interface AccessState {
  roles: readonly AccessRole[];
  users: readonly User[];
  groups: readonly UserGroup[];
  catalogs: readonly Catalog[];
  /** Только в черновике: кого удалили, потому что сняли последние роли, и какие. Серверу это не уходит */
  bare?: Readonly<Record<string, readonly string[]>>;
  /** Только в черновике: у кого при связи с каталогом заменили личные роли, какими они были и что дали взамен */
  swapped?: Readonly<Record<string, Pick<User, "roleIds" | "roleUntil"> & { given: readonly string[] }>>;
}
export type Part = Exclude<keyof AccessState, "bare" | "swapped">;

interface Index {
  roles: ReadonlyMap<string, AccessRole>;
  users: ReadonlyMap<string, User>;
  groupsOf: ReadonlyMap<string, readonly UserGroup[]>;
}
const indexes = new WeakMap<AccessState, Index>();
// Состояние не меняется, а заменяется: указатель строится один раз
export function indexOf(state: AccessState): Index {
  const ready = indexes.get(state);
  if (ready) return ready;
  const groupsOf = new Map<string, UserGroup[]>();
  for (const g of state.groups)
    for (const id of g.memberIds) {
      const list = groupsOf.get(id);
      if (list) list.push(g);
      else groupsOf.set(id, [g]);
    }
  const byId = <T extends { id: string }>(list: readonly T[]) => new Map(list.map((x) => [x.id, x]));
  const index = { roles: byId(state.roles), users: byId(state.users), groupsOf };
  indexes.set(state, index);
  return index;
}
export const roleOf = (state: AccessState, id: string) => indexOf(state).roles.get(id);
export const userOf = (state: AccessState, id: string) => indexOf(state).users.get(id);
export const groupsOf = (state: AccessState, userId: string) => indexOf(state).groupsOf.get(userId) ?? [];
export const groupOf = (state: AccessState, id: string) => state.groups.find((g) => g.id === id);
export const catalogOf = (state: AccessState, id: string | null | undefined) => state.catalogs.find((c) => c.id === id);

export const isCodes = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

// Перечни прав — множества: порядок не значит ничего. «Не задано» — нет ключа, null, "" , false и пустой перечень
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) {
    const list = v.map(canonical);
    return list.length ? list.map((x) => JSON.stringify(x)).sort() : null;
  }
  if (!isRecord(v)) return v === "" || v === false ? null : (v ?? null);
  // Нет enabled — включено (расписание каталога, с 0.96.0): «выключено» пустым не считаем
  const entries = Object.entries(v)
    .map(([key, x]) => [key, key === "enabled" ? (x === false ? "off" : null) : canonical(x)] as const)
    .filter(([, x]) => x !== null)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.length ? Object.fromEntries(entries) : null;
}
export const equal = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** Копия без полей. */
export function omit<T extends object, K extends keyof T>(of: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...of };
  for (const key of keys) Reflect.deleteProperty(copy, key);
  return copy;
}
