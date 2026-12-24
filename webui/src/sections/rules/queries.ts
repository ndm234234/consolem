import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getAccess,
  getModeCurrent,
  getModes,
  listDayGroups,
  listRuleFires,
  listRuleVersions,
} from "../../core/api/gen/contract";
import type { RoleRow } from "../../core/api/gen/contract.schemas";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useNamedRules } from "../../core/rules";
import { schedulesQuery } from "../../core/schedules";
import { referenceQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";

// Первое слово ключа — как в core/units/liveUpdates.ts: поток событий перечитывает по нему
export const firesQuery = (id: string) =>
  queryOptions({
    queryKey: ["ruleFires", id],
    queryFn: async () => (await listRuleFires(id)).items,
  });
/** Ход запуска по его корневой работе: запись, которой в последних уже нет. Нет и здесь — null */
export const workFireQuery = (id: string, workId: string) =>
  queryOptions({
    queryKey: ["ruleFires", id, "work", workId],
    queryFn: async () => (await listRuleFires(id, { workId })).items.find((f) => f.by === "work") ?? null,
  });
export const versionsQuery = (id: string) =>
  queryOptions({
    // Версия появляется с каждым сохранением: ключ «rules», чтобы событие правила перечитало и её
    queryKey: ["rules", id, "versions"],
    queryFn: async () => (await listRuleVersions(id)).items,
  });
export const dayGroupsQuery = queryOptions({
  queryKey: ["dayGroups"],
  queryFn: async () => (await listDayGroups()).items,
});
export const modesQuery = queryOptions({ queryKey: ["modes"], queryFn: () => getModes() });
export const modeCurrentQuery = queryOptions({ queryKey: ["modeCurrent"], queryFn: () => getModeCurrent() });

/** Что перечитать после записи расписания */
export const SCHEDULE_KEYS = ["schedules", "modes", "modeCurrent", "rules"];

/** Списки раздела; чего система не умеет — пусто. */
export function useLists() {
  const { can } = useSystem();
  const rules = useNamedRules();
  const schedules = useQuery({ ...schedulesQuery, enabled: can("listSchedules") });
  const groups = useQuery({ ...dayGroupsQuery, enabled: can("listDayGroups") });
  const modes = useQuery({ ...modesQuery, enabled: can("getModes") });
  const current = useQuery({ ...modeCurrentQuery, enabled: can("getModeCurrent") });
  return {
    rules: rules.data ?? [],
    failed: rules.error ?? schedules.error,
    /** Первого ответа ещё нет. Повтор после отказа — не то же: экран уже показан, и ждать заново значило бы мигать */
    loading: [rules, schedules, groups].some((list) => list.isLoading && !list.isFetched),
    schedules: schedules.data ?? [],
    groups: groups.data ?? [],
    modes: modes.data?.items ?? [],
    modesVersion: modes.data?.version ?? "",
    current: current.data ?? null,
  };
}

export const useReference = () => useQuery(referenceQuery).data;

export const rolesQuery = queryOptions({ queryKey: ["access", "roles"], queryFn: () => getAccess() });
export function useRoles(): RoleRow[] {
  const { can } = useSystem();
  return useQuery({ ...rolesQuery, enabled: can("getAccess") }).data?.roles ?? [];
}
/** Роли, которым расписание системы ограничивает вход. unread — есть ли такие, консоль не знает. */
export function useScheduleRoles({ fresh = false } = {}) {
  const { can, feature } = useSystem();
  const on = feature("accessRoleSchedule");
  const { data, error, isFetching, refetch } = useQuery({
    ...rolesQuery,
    enabled: on && can("getAccess"),
    ...(fresh && { refetchOnMount: "always" }),
  });
  const busy = on && isFetching && (fresh || !data);
  return {
    roles: (on && data?.roles) || [],
    busy,
    unread: on && !busy && (!!error || !data),
    retry: can("getAccess") ? () => void refetch() : undefined,
  };
}

/** Запись на сервер: перечитать задетое, отказ — уведомлением. Вернёт null при отказе. say — свои слова отказа. */
export function useAct() {
  const client = useQueryClient();
  const problemText = useProblemText();
  return async <T>(
    keys: readonly string[],
    run: () => Promise<T>,
    say?: (e: unknown) => string | undefined,
  ): Promise<{ value: T } | null> => {
    try {
      return { value: await run() };
    } catch (e) {
      toast(say?.(e) ?? problemText(e));
      return null;
    } finally {
      await Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] })));
    }
  };
}

/**
 * Записи по очереди: следующая читает уже перечитанное. Поле пишется по уходу из него, и щелчок по соседней кнопке
 * начал бы вторую запись той же версии.
 */
export function useInTurn() {
  const client = useQueryClient();
  return <T>(run: () => Promise<T>): Promise<T> =>
    client
      .getMutationCache()
      .build(client, { scope: { id: "rules" }, networkMode: "always", mutationFn: run })
      .execute(undefined);
}
