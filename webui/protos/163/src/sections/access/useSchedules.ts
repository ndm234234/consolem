import { useQuery } from "@tanstack/react-query";
import { useSystem } from "../../core/kinds/SystemProvider";
import { schedulesQuery } from "../../core/schedules";
import type { AccessRole } from "./model";

export type Login = Pick<AccessRole, "loginSchedule" | "scheduleId">;

/** Расписания системы, которые задают роли время входа. on — система это умеет. */
export function useSchedules() {
  const { can, feature } = useSystem();
  const on = feature("accessRoleSchedule") && can("listSchedules");
  const { data, error, isFetching, refetch } = useQuery({ ...schedulesQuery, enabled: on });
  // Прочитанное для автоматизации лежит в том же кеше: без возможности роль о нём не знает
  return { on, list: on ? data : undefined, error, isFetching, refetch };
}
/** Расписание ограничивает вход. Непрочитанное считаем ограничением: роль его хранит. */
export function useIsLimited() {
  const { list } = useSchedules();
  return ({ loginSchedule, scheduleId }: Login) =>
    scheduleId ? list?.find((s) => s.id === scheduleId)?.kind !== "always" : loginSchedule !== 0;
}
