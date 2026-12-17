import { useQuery } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";
import { getAccessPolicy } from "../../core/api/gen/contract";
import type { AccessPolicy } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";

/** Правило одного пользователя: нет — как в его ролях. */
export type TwoFactorRule = "required" | "exempt";
interface Stub {
  roles: Readonly<Record<string, boolean>>;
  users: Readonly<Record<string, TwoFactorRule | undefined>>;
  /** Опция «Всем пользователям» */
  all: boolean;
}
/**
 * Заглушка прототипа 174: в контракте нет требования 2FA у роли и у пользователя и значения «всем» у политики входа.
 * Живёт до перезагрузки страницы. Начало — учебный набор: «Только просмотр» требует 2FA, экран tv.hall освобождён.
 */
export const twoFactorStub = createStore<Stub>(() => ({
  roles: { "80000006-0000-4000-8000-000000000000": true },
  users: { "90000023-0000-4000-8000-000000000000": "exempt" },
  all: false,
}));

/** Роли и пользователи сервера вместе с правилами заглушки. */
export const withRules = <R extends { id: string }, U extends { id: string }>(
  roles: readonly R[],
  users: readonly U[],
) => {
  const stub = twoFactorStub.getState();
  return {
    roles: roles.map((r) => (stub.roles[r.id] ? { ...r, twoFactorRequired: true } : r)),
    users: users.map((u) => (stub.users[u.id] ? { ...u, twoFactorRule: stub.users[u.id] } : u)),
  };
};
/** «Применить»: правила — в заглушку, а не на сервер. */
export const saveRules = (
  roles: readonly { id: string; twoFactorRequired?: boolean | undefined }[],
  users: readonly { id: string; twoFactorRule?: TwoFactorRule | undefined }[],
) =>
  twoFactorStub.setState({
    roles: Object.fromEntries(roles.filter((r) => r.twoFactorRequired).map((r) => [r.id, true])),
    users: Object.fromEntries(users.filter((u) => u.twoFactorRule).map((u) => [u.id, u.twoFactorRule])),
  });

export type TwoFactorScope = "off" | "admins" | "all";
export const readPolicy = async (): Promise<AccessPolicy> => withAll(await getAccessPolicy());
export const withAll = (policy: AccessPolicy): AccessPolicy =>
  twoFactorStub.getState().all ? { ...policy, twoFactor: "all" as NonNullable<AccessPolicy["twoFactor"]> } : policy;

/** Кому 2FA обязательна по политике входа. undefined — политику консоль не читает или ещё не прочла. */
export function useTwoFactorScope(): TwoFactorScope | undefined {
  const { can } = useSystem();
  return useQuery({ queryKey: ["access", "policy"], enabled: can("getAccessPolicy"), queryFn: readPolicy }).data
    ?.twoFactor;
}
