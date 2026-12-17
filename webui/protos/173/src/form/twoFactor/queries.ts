import { queryOptions, useQuery } from "@tanstack/react-query";
import { getAccess, listAccessGroups, listAccessUsers } from "../../core/api/gen/contract";
import { compareText } from "../../core/i18n/compare";
import { meQuery } from "../../core/kinds/queries";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { todayIso } from "../../core/zone";
import { holdsAdmin } from "./admins";

interface Page<T> {
  items: T[];
  nextCursor?: string;
}
async function readAll<T>(read: (ask: { cursor?: string }) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await read(cursor === undefined ? {} : { cursor });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return items;
}

export interface Person {
  id: string;
  login: string;
  name: string;
  /** Вход по коду включён; нет — сервер состояния не называет */
  on: boolean | undefined;
  admin: boolean;
}
// Ключи начинаются с «access»: событие потока и команда обновят их вместе с разделом «Права»
/** Пользователи системы для окна «Вход по коду у пользователей». */
export const peopleQuery = ({ can, limits: { pageMax: limit } }: Pick<System, "can" | "limits">) =>
  queryOptions({
    queryKey: ["access", "twoFactorPeople"],
    queryFn: async (): Promise<Person[]> => {
      const [{ roles }, users, groups] = await Promise.all([
        getAccess(),
        readAll((ask) => listAccessUsers({ ...ask, limit })),
        can("listAccessGroups") ? readAll((ask) => listAccessGroups({ ...ask, limit })) : [],
      ]);
      const today = todayIso();
      return users
        .map((u) => ({
          id: u.id,
          login: u.login,
          name: u.name,
          on: u.twoFactorEnabled,
          admin: holdsAdmin({ roles, groups }, u, today),
        }))
        .toSorted((a, b) => compareText(a.login, b.login, true));
    },
  });

/** Что система умеет и что можно вошедшему. Операции входа по коду не живут друг без друга. */
export function useTwoFactorRights() {
  const { can, manages } = useSystem();
  const me = useQuery(meQuery).data;
  return {
    ready: can("createTwoFactorSecret") && can("enableTwoFactor") && can("disableTwoFactor"),
    myId: me?.userId,
    login: me?.login ?? "",
    /** Меняет других, а себя выключает без кода */
    manager: manages("ALL"),
    admin: me?.rights?.admin ?? true,
  };
}

/** Вошедший и его вход по коду. undefined — ещё читаем, on: undefined — сервер состояния не называет. */
export function useMyTwoFactor(): { on: boolean | undefined } | undefined {
  const {
    can,
    limits: { pageMax: limit },
  } = useSystem();
  const { ready, myId, login } = useTwoFactorRights();
  const reads = can("listAccessUsers");
  const { data, isError } = useQuery({
    queryKey: ["access", "twoFactorMe", myId],
    enabled: ready && reads && myId !== undefined,
    queryFn: async () => {
      let cursor: string | undefined;
      for (;;) {
        const page = await listAccessUsers({ q: login, limit, ...(cursor !== undefined && { cursor }) });
        const mine = page.items.find((u) => u.id === myId);
        cursor = page.nextCursor;
        if (mine || cursor === undefined) return { on: mine?.twoFactorEnabled };
      }
    },
  });
  if (!ready || myId === undefined) return undefined;
  return data ?? (isError || !reads ? { on: undefined } : undefined);
}

/** Что предложить: состояние неизвестно — обе команды, сервер ответит сам. */
export const commandsFor = (on: boolean | undefined): readonly ("on" | "off")[] =>
  on === undefined ? ["on", "off"] : on ? ["off"] : ["on"];
