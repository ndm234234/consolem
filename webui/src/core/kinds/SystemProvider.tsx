import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { TimeZone } from "../i18n/I18n";
import { accessDeniedQuery, kindsQuery, meQuery, referenceQuery } from "./queries";
import { buildSystem, type System } from "./system";

const SystemContext = createContext<System | null>(null);

/**
 * Консоль рисуется, когда известно, что умеет система. Отказ — граница ошибок выше.
 * Не Suspense: после его заставки React держит готовый экран ещё 300 мс.
 */
export function SystemProvider({ children }: { children: ReactNode }) {
  const reference = useQuery({ ...referenceQuery, throwOnError: hasNoData }).data;
  const kinds = useQuery({ ...kindsQuery, throwOnError: hasNoData }).data?.list;
  const me = useQuery({ ...meQuery, throwOnError: hasNoData }).data;
  // Ответа не ждём: раздел виден, пока сервер не отказал
  const readsAccess = reference?.capabilities.operations.includes("getAccess") ?? false;
  const denied = useQuery({ ...accessDeniedQuery, enabled: readsAccess }).data === true;
  const rights = me?.rights;
  const system = useMemo(
    () => reference && kinds && buildSystem(reference, kinds, denied, rights),
    [reference, kinds, denied, rights],
  );
  // Права сменились, пока консоль открыта: запреты в прочитанных объектах прежние — читаем заново
  const client = useQueryClient();
  const key = rights && JSON.stringify(rights);
  const seen = useRef(key);
  useEffect(() => {
    if (seen.current !== undefined && seen.current !== key)
      void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "me" });
    seen.current = key;
  }, [client, key]);
  return (
    system &&
    me && (
      <SystemContext value={system}>
        <TimeZone zone={me.timezone}>{children}</TimeZone>
      </SystemContext>
    )
  );
}

// Прочитанное остаётся на экране, даже если перечитать не вышло
const hasNoData = (_: unknown, { state }: { state: { data: unknown } }) => state.data === undefined;

/** Часть экрана, где вошедшему можно меньше: карточка объекта, раздел. */
export const SystemPart = ({ system, children }: { system: System; children: ReactNode }) => (
  <SystemContext value={system}>{children}</SystemContext>
);

export function useSystem(): System {
  const system = useContext(SystemContext);
  if (!system) throw new Error("useSystem вне SystemProvider");
  return system;
}
