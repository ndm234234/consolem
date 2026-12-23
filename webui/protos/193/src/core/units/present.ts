import { getUnit, listUnits } from "../api/gen/contract";
import type { Unit } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";

/** Кто из объектов есть на сервере, а кого нет. О ком нет ни того, ни другого, сервер не сказал. */
export interface Present {
  units: Unit[];
  gone: ReadonlySet<string>;
}
const AT_ONCE = 20;

/**
 * Прочитать объекты по uid и узнать, кого больше нет. Когда источник не отвечает (unavailable), список приходит неполным:
 * тогда об отсутствии судит только ответ 404 на сам объект.
 */
export async function presentUnits(ids: readonly string[], idsMax: number): Promise<Present> {
  const units: Unit[] = [];
  let isPartial = false;
  for (let i = 0; i < ids.length; i += idsMax) {
    let cursor: string | undefined;
    do {
      const part = ids.slice(i, i + idsMax).join(",");
      const page = await listUnits({ limit: 1000, ids: part, ...(cursor && { cursor }) });
      units.push(...page.items);
      isPartial ||= !!page.unavailable?.length;
      cursor = page.nextCursor;
    } while (cursor);
  }
  const found = new Set(units.map((u) => u.uid));
  const missing = ids.filter((id) => !found.has(id));
  if (!isPartial) return { units, gone: new Set(missing) };
  const gone = new Set<string>();
  const ask = async (id: string) => {
    try {
      units.push(await getUnit(id));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) gone.add(id);
    }
  };
  for (let i = 0; i < missing.length; i += AT_ONCE) await Promise.all(missing.slice(i, i + AT_ONCE).map(ask));
  return { units, gone };
}
