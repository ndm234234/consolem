import { queryOptions } from "@tanstack/react-query";
import { listUnits } from "../api/gen/contract";
import type { ListUnitsParams, Unit } from "../api/gen/contract.schemas";
import type { System } from "../kinds/system";

/** Все объекты отбора, страница за страницей. */
export async function allUnits(params: ListUnitsParams): Promise<Unit[]> {
  const out: Unit[] = [];
  let cursor: string | undefined;
  do {
    const page = await listUnits({ limit: 1000, ...params, ...(cursor && { cursor }) });
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}
/** Объекты по uid; сервер даёт их частями по idsMax. */
export async function unitsByIds(ids: readonly string[], idsMax: number): Promise<Unit[]> {
  const parts = Array.from({ length: Math.ceil(ids.length / idsMax) }, (_, i) =>
    ids.slice(i * idsMax, (i + 1) * idsMax),
  );
  return (await Promise.all(parts.map((part) => allUnits({ ids: part.join(",") })))).flat();
}
export const unitsQuery = (params: ListUnitsParams) =>
  queryOptions({ queryKey: ["units", "all", params], staleTime: 0, queryFn: () => allUnits(params) });
/** Работы этих видов: со ссылкой на объект (ref) или под родителем. Новые приходят сами: liveUpdates */
export const runsQuery = (kinds: readonly string[], of: { ref: string } | { parentId: string }) =>
  queryOptions({
    queryKey: ["units", "runs", kinds, of],
    staleTime: 0,
    queryFn: () => allUnits({ kind: kinds.join(","), ...of }),
  });

/** Отбор видов, под который ничего не подходит: пустой сервер понял бы как «все виды» */
export const NO_KINDS = "—";
/** Виды, которые показывает срез: x-ui-category.view. */
export const kindsOfView = ({ kinds }: Pick<System, "kinds">, view: string) =>
  [...kinds.values()]
    .filter((k) => k["x-ui-category"]?.some((c) => (c.view as string | undefined) === view))
    .map((k) => k.kind)
    .join(",") || NO_KINDS;

/** До max объектов отбора. Пустая страница с nextCursor — ещё не конец: сервер ищет частями. */
export async function findUnits(params: ListUnitsParams, max: number, signal: AbortSignal): Promise<Unit[]> {
  const out: Unit[] = [];
  let cursor: string | undefined;
  do {
    const limit = Math.min(max - out.length, 1000);
    const page = await listUnits({ ...params, limit, ...(cursor && { cursor }) }, { signal });
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}

/** Начало отбора: не больше max объектов. Пришёл ещё один — это не все, дальше ищет сервер. */
export const firstUnitsQuery = (params: ListUnitsParams, max: number) =>
  queryOptions({
    queryKey: ["units", "first", params, max],
    staleTime: 0,
    queryFn: ({ signal }) => findUnits(params, max + 1, signal),
  });
