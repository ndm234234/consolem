import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import type { RuleFire } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { firesQuery } from "./queries";

const combine = (results: UseQueryResult<{ id: string; list: RuleFire[] }>[]): ReadonlyMap<string, RuleFire[]> =>
  new Map(results.flatMap(({ data }) => (data?.list.length ? [[data.id, data.list] as const] : [])));

/** Запуски правил; правило без запусков в ответ не входит. Общего списка запусков в контракте нет — читаем по правилу. */
export function useFires(ids: readonly string[]): ReadonlyMap<string, RuleFire[]> {
  const { can } = useSystem();
  return useQueries({
    queries: (can("listRuleFires") ? ids : []).map((id) => ({
      ...firesQuery(id),
      staleTime: 30_000,
      select: (list: RuleFire[]) => ({ id, list }),
    })),
    combine,
  });
}

/** Правило запускалось по-настоящему */
export const realFires = (list: readonly RuleFire[] = []) => list.filter((f) => f.by !== "test");
export const fired = (fires: ReadonlyMap<string, RuleFire[]>, id: string) => realFires(fires.get(id)).length > 0;

type FireStep = RuleFire["steps"][number];
/** Обычное правило запустило задание и не ждёт его */
const startsTask = (s: FireStep) => /^runWork\.(started|notStarted)$/.test(s.note?.code ?? "");
/** Шаги для разбора. Исходов у такого задания нет: их ветки в записи сервера всегда пустые. */
export function shownSteps(steps: readonly FireStep[]): FireStep[] {
  const tasks = new Set(steps.filter(startsTask).map((s) => s.path));
  return steps.filter((s) => !s.skip || !tasks.has(s.path.split(".").slice(0, -1).join(".")));
}

/** Сколько действий запуска получилось: «частично 1 из 2» */
export function doneOf({ steps }: RuleFire): { ok: number; all: number } {
  // Задание обычного правила — тоже действие, хотя шаг и control: так же считает сервер
  const acts = steps.filter((s) => !s.control || startsTask(s));
  return { ok: acts.filter((s) => s.state === "ok" || s.state === "would").length, all: acts.length };
}
