import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { listRuleVersions, listRules } from "./api/gen/contract";
import type { Rule, Unit } from "./api/gen/contract.schemas";
import type { System } from "./kinds/system";
import { useSystem } from "./kinds/SystemProvider";
import { NO_KINDS, unitsQuery } from "./units/lists";

/** Правила: их читают и раздел автоматизации, и карточки. */
export const rulesQuery = queryOptions({
  // Первое слово — как в core/units/liveUpdates.ts: поток событий перечитывает по нему
  queryKey: ["rules"],
  queryFn: async () => (await listRules()).items.toSorted((a, b) => a.order - b.order),
});

/** Пометка «отмена»: номер отменяемой версии — сервер уберёт её из истории, если она последняя. */
export async function undoNote(ruleId: string) {
  const versions = await listRuleVersions(ruleId).catch(() => null);
  const number = Math.max(0, ...(versions?.items.map((v) => v.number) ?? []));
  return { code: "undo" as const, params: { number } };
}

/** Правило, в котором записан ход сценария */
export const flowOf = (unit: Unit) => {
  const id = unit.properties["scenarioId"];
  return typeof id === "string" ? id : "";
};
/** Виды сценариев */
export const scenarioKinds = ({ kinds }: Pick<System, "kinds">) =>
  [...kinds.values()].filter((k) => k.implements?.includes("core.task/1")).map((k) => k.kind);
/** Объекты сценариев: отбор тот же, что у раздела автоматизации. null — таких видов нет */
function scenariosQuery(system: Pick<System, "kinds" | "can">) {
  const own = scenarioKinds(system);
  // Имена читают десятки полей сразу; об изменении объекта скажет поток
  return own.length && system.can("listUnits") ? { ...unitsQuery({ kind: own.join(",") }), staleTime: 30_000 } : null;
}
/** Сценарий — правило с ходом и объект. Имя на экране одно: имя объекта, его меняют и в «Оборудовании». */
export function withNames(rules: readonly Rule[], scenarios: readonly Unit[]): Rule[] {
  const names = new Map<string, string>();
  // Ход один на двоих: правило называют по первому
  for (const u of scenarios) if (!names.has(flowOf(u))) names.set(flowOf(u), u.name);
  return rules.map((r) => {
    const name = names.get(r.id);
    return name === undefined || name === r.name ? r : { ...r, name };
  });
}
/** Прочитанные правила — с именами для экрана. */
export function useWithNames(rules: readonly Rule[] | undefined, enabled = true): Rule[] | undefined {
  const query = scenariosQuery(useSystem());
  const { data: scenarios } = useQuery({
    ...(query ?? unitsQuery({ kind: NO_KINDS })),
    enabled: enabled && query !== null,
  });
  return useMemo(() => rules && withNames(rules, scenarios ?? []), [rules, scenarios]);
}
/** Правила с именами для экрана. */
export function useNamedRules(enabled = true) {
  const { can } = useSystem();
  const { data, error, isLoading, isFetched } = useQuery({ ...rulesQuery, enabled: enabled && can("listRules") });
  return { data: useWithNames(data, enabled), error, isLoading, isFetched };
}
/** То же из уже прочитанного. */
export function readNamedRules(client: QueryClient, system: System): Rule[] {
  const query = scenariosQuery(system);
  return withNames(
    client.getQueryData(rulesQuery.queryKey) ?? [],
    (query && client.getQueryData(query.queryKey)) ?? [],
  );
}
