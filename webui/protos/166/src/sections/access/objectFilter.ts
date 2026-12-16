import type { Target } from "./levels";

/** Признаки объекта: код признака → значение. Нет значения — признак к объекту не относится. */
export type Facts = Readonly<Partial<Record<FactId, string>>>;
export const FACTS = ["type", "level", "source", "start", "link"] as const;
export type FactId = (typeof FACTS)[number];
/** Отбор: у каждого признака — любые из отмеченных значений. */
export type ObjectFilter = Readonly<Partial<Record<FactId, readonly string[]>>>;

const fits = (facts: Facts | undefined, filter: ObjectFilter, except?: FactId) =>
  FACTS.every((id) => {
    const wanted = id === except ? [] : (filter[id] ?? []);
    return !wanted.length || wanted.includes(facts?.[id] ?? "");
  });
export const filtered = (list: readonly Target[], facts: ReadonlyMap<string, Facts>, filter: ObjectFilter) =>
  list.filter((x) => fits(facts.get(x.id), filter));
export function toggled(filter: ObjectFilter, id: FactId, value: string): ObjectFilter {
  const now = filter[id] ?? [];
  return { ...filter, [id]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] };
}
export const isEmpty = (filter: ObjectFilter) => FACTS.every((id) => !filter[id]?.length);
/** Значения признака и сколько объектов даст каждое при остальном отборе; отмеченные видны и с нулём. */
export function countsOf(
  list: readonly Target[],
  facts: ReadonlyMap<string, Facts>,
  filter: ObjectFilter,
  id: FactId,
): { value: string; n: number }[] {
  const n = new Map((filter[id] ?? []).map((v) => [v, 0]));
  for (const x of list) {
    const value = facts.get(x.id)?.[id];
    if (value !== undefined && fits(facts.get(x.id), filter, id)) n.set(value, (n.get(value) ?? 0) + 1);
  }
  return [...n]
    .map(([value, count]) => ({ value, n: count }))
    .sort((a, b) => b.n - a.n || (a.value < b.value ? -1 : 1));
}
