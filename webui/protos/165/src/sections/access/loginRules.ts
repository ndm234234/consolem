import type { MessageKey } from "../../core/i18n/languages";
import type { AccessRole } from "./model";

/** Требования политики к логину нового пользователя. */
export interface LoginRules {
  minLength: number;
  minDigits: number;
  notRoleName: boolean;
}
export const NO_LOGIN_RULES: LoginRules = { minLength: 0, minDigits: 0, notRoleName: false };

interface Rule {
  text: MessageKey;
  values: Record<string, number>;
  ok: boolean;
}
const low = (s: string) => s.trim().toLowerCase();
/** Требования и выполнены ли они. */
export function loginRules(rules: LoginRules, login: string, roles: readonly Pick<AccessRole, "name">[]): Rule[] {
  const { minLength, minDigits, notRoleName } = rules;
  const name = login.trim();
  const digits = name.match(/\d/g)?.length ?? 0;
  return [
    ...(minLength
      ? [{ text: "access.login.length" as const, values: { n: minLength }, ok: name.length >= minLength }]
      : []),
    ...(minDigits ? [{ text: "access.login.digits" as const, values: { n: minDigits }, ok: digits >= minDigits }] : []),
    ...(notRoleName
      ? [{ text: "access.login.notRole" as const, values: {}, ok: !roles.some((r) => low(r.name) === low(name)) }]
      : []),
  ];
}

/** Первый свободный логин «User1», «User2»… Нулей перед числом столько, сколько просят требования. */
export function freeLogin(
  users: readonly { login: string }[],
  rules: LoginRules,
  roles: readonly Pick<AccessRole, "name">[] = [],
): string {
  const word = "User";
  const taken = new Set([
    ...users.map((u) => low(u.login)),
    ...(rules.notRoleName ? roles.map((r) => low(r.name)) : []),
  ]);
  for (let n = 1; ; n++) {
    const login = word + String(n).padStart(Math.max(rules.minDigits, rules.minLength - word.length), "0");
    if (!taken.has(low(login))) return login;
  }
}
