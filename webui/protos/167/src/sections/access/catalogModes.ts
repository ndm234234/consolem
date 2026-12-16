import { catalogOf, equal, type AccessRole, type AccessState, type Catalog } from "./model";
import { USERS_RIGHT } from "./people";

export const MODES = ["users", "groups", "usersInGroups", "usersAndUsersInGroups"] as const;
export type Mode = (typeof MODES)[number];
/** Режим не назван — «Группы»: так система работала до контракта 0.92.0. */
export const modeOf = ({ searchMode }: Pick<Catalog, "searchMode">): Mode => searchMode ?? "groups";

/** Поля поиска: их пишут и карточка, и мастер. */
export type Search = Pick<Catalog, "filter" | "loginAttr" | "nameAttr"> &
  Required<Pick<Catalog, "searchMode" | "groupFilter" | "dnAttr">>;
type Filled = Omit<Search, "searchMode">;
export const TEMPLATES = {
  ad: {
    filter: "(objectClass=user)",
    groupFilter: "(objectClass=group)",
    loginAttr: "sAMAccountName",
    nameAttr: "displayName",
    dnAttr: "distinguishedName",
  },
  openLdap: {
    filter: "(objectClass=inetOrgPerson)",
    groupFilter: "(objectClass=groupOfNames)",
    loginAttr: "uid",
    nameAttr: "cn",
    dnAttr: "entryDN",
  },
} as const satisfies Record<string, Filled>;
export type Template = keyof typeof TEMPLATES;
export const TEMPLATE_NAMES: Record<Template, string> = { ad: "Active Directory", openLdap: "OpenLDAP" };
const IDS: readonly Template[] = ["ad", "openLdap"];
const KEYS = ["filter", "groupFilter", "loginAttr", "nameAttr", "dnAttr"] as const;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();

/** Шаблон каталог не хранит: его называет атрибут DN. null — атрибут свой. */
export const templateOf = (dnAttr: string): Template | null =>
  IDS.find((id) => same(dnAttr, TEMPLATES[id].dnAttr)) ?? null;
/** Что меняет шаблон: пустое и то, что поставил другой шаблон. Своё значение человека остаётся. */
export function fromTemplate(now: Filled, id: Template): Partial<Filled> {
  const keys = KEYS.filter(
    (key) => key === "dnAttr" || !now[key].trim() || IDS.some((other) => same(now[key], TEMPLATES[other][key])),
  );
  return Object.fromEntries(keys.map((key) => [key, TEMPLATES[id][key]]));
}

/** Роль, которая даёт права администратора или управление правами. */
export const isStrong = (role: AccessRole) => role.global.unr || role.global.feat.includes(USERS_RIGHT);
/** Каталог даёт такую роль новым пользователям: его меняет только администратор. */
export const makesStrong = (state: AccessState, catalog: Catalog | undefined) =>
  state.roles.some((r) => isStrong(r) && catalog?.rolesForNewUsers?.includes(r.id));

const DN = /^\s*[a-z][\w.-]*\s*=\s*[^,=]+(\s*,\s*[a-z][\w.-]*\s*=\s*[^,=]+)*\s*$/i;
export const isDn = (text: string) => DN.test(text.replace(/\\./g, "_"));
/** Первая часть DN: «CN=Operators,DC=corp» → «Operators». */
export const dnName = (dn: string) =>
  (/^\s*[^=]+=((?:\\.|[^,\\])*)/.exec(dn)?.[1] ?? dn).replace(/\\(.)/g, "$1").trim();

/** Новые каталоги и те, у которых сменились роли новых пользователей. */
export const worthSync = (from: AccessState, to: AccessState): string[] =>
  to.catalogs
    .filter((c) => {
      const was = catalogOf(from, c.id);
      return !was || (modeOf(c) !== "groups" && !equal(was.rolesForNewUsers, c.rolesForNewUsers));
    })
    .map((c) => c.id);
