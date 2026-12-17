import { useCallback } from "react";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import type { AccessState } from "./model";

const LOGIN = {
  length: "access.refused.login.length",
  digits: "access.refused.login.digits",
  roleName: "access.refused.login.roleName",
} as const;
const isLoginReason = (reason: unknown): reason is keyof typeof LOGIN => typeof reason === "string" && reason in LOGIN;

/** Почему сервер не принял черновик: у отказа по логину и паролю — чей он и что не так. */
export function useRefusal() {
  const t = useT();
  const problemText = useProblemText();
  return useCallback(
    (error: unknown, state: AccessState): string => {
      const { code, field, params = {} } = (error instanceof ApiError && error.problem) || {};
      const { id, reason, value } = params;
      if (code === "LOGIN_TAKEN" && field === "ldapLink") {
        const owner = state.users.find((u) => u.id === params.userId)?.login;
        const ldap = typeof value === "string" ? value : "";
        return owner === undefined
          ? t("ldap.refused.busy", { ldap })
          : t("ldap.refused.busyBy", { ldap, login: owner });
      }
      if (code === "LOGIN_TAKEN" && typeof value === "string") return t("access.refused.login.taken", { login: value });
      const login = state.users.find((u) => u.id === id)?.login;
      if (login === undefined) return problemText(error);
      if (field === "login" && isLoginReason(reason)) return t(LOGIN[reason], { login });
      if (field === "oldPassword" && reason === "wrong") return t("access.password.refused.wrong");
      if (field === "password" && reason === "history") return t("access.password.refused.history", { login });
      if (code === "PASSWORD_POLICY") return t("access.refused.password", { login });
      return problemText(error);
    },
    [t, problemText],
  );
}
