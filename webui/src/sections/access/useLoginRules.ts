import { useQuery } from "@tanstack/react-query";
import { getAccessPolicy } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { loginProblem } from "./checks";
import { freeLogin, loginRules, NO_LOGIN_RULES, type LoginRules } from "./loginRules";
import { NEW_USER } from "./newUserForm";
import { useAccessReference } from "./useWords";
import { startWizard } from "./wizardStore";

/** Требования к логину. Система без них (accessLoginRules) ничего не требует. */
export function useLoginRules(): LoginRules {
  const { can, feature } = useSystem();
  const { policyFields } = useAccessReference();
  const on = can("getAccessPolicy") && feature("accessLoginRules");
  // Тот же ключ, что у «Опции → Безопасность»: изменение требований видно сразу
  const { data } = useQuery({ queryKey: ["access", "policy"], enabled: on, queryFn: () => getAccessPolicy() });
  if (!on || !data) return NO_LOGIN_RULES;
  const has = (field: string) => policyFields?.includes(field) ?? true;
  return {
    minLength: has("loginMinLength") ? data.loginMinLength : 0,
    minDigits: has("loginMinDigits") ? data.loginMinDigits : 0,
    notRoleName: has("loginNotRoleName") && data.loginNotRoleName,
  };
}

/** Чем плох логин, словами. null — годится. selfId — чей это логин сейчас. */
export function useLoginProblem() {
  const t = useT();
  const { state } = useAccess();
  const rules = useLoginRules();
  return (login: string, selfId?: string): string | null => {
    const why = loginProblem(login, state, selfId);
    if (why) return t(why);
    const broken = loginRules(rules, login, state.roles).find((r) => !r.ok);
    return broken ? t(broken.text, broken.values) : null;
  };
}

export function useFreeLogin() {
  const { state } = useAccess();
  const rules = useLoginRules();
  return () => freeLogin(state.users, rules, state.roles);
}
/** Открыть мастер «Новый пользователь»: логин свободен, роль — та, от которой его открыли. */
export function useStartUser() {
  const free = useFreeLogin();
  return (roleId?: string) =>
    startWizard(
      "user",
      { ...NEW_USER, login: free(), step: 0, touched: false, roleIds: roleId ? [roleId] : [], until: "" },
      // Начатая копия — о другом: сначала спросить
      (f) => !f.copy && (roleId === undefined || f.roleIds.includes(roleId)),
    );
}
