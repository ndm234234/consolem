import { useQuery } from "@tanstack/react-query";
import { getAccessPolicy } from "../../core/api/gen/contract";
import type { AccessPolicy, AccessUserTwoFactorRule } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";

/** Требование одного пользователя (0.99.0): нет — как в его ролях. */
export type TwoFactorRule = AccessUserTwoFactorRule;
/** Кому 2FA обязательна по политике входа. */
export type TwoFactorScope = "off" | "admins" | "all";

export const scopeOf = (policy: AccessPolicy): TwoFactorScope =>
  policy.twoFactorAll ? "all" : (policy.twoFactor ?? "off");

/** Кому 2FA обязательна по политике входа. undefined — политику консоль не читает или ещё не прочла. */
export function useTwoFactorScope(): TwoFactorScope | undefined {
  const { can } = useSystem();
  const policy = useQuery({
    queryKey: ["access", "policy"],
    enabled: can("getAccessPolicy"),
    queryFn: () => getAccessPolicy(),
  }).data;
  return policy && scopeOf(policy);
}
