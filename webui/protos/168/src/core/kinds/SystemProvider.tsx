import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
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
  const system = useMemo(() => reference && kinds && buildSystem(reference, kinds, denied), [reference, kinds, denied]);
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

export function useSystem(): System {
  const system = useContext(SystemContext);
  if (!system) throw new Error("useSystem вне SystemProvider");
  return system;
}
