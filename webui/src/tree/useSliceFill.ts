import { useQuery } from "@tanstack/react-query";
import { getTreePaths } from "../core/api/gen/contract";
import { useDomainChoice } from "../core/domain/domain";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { layoutOf, type Grouping, type SliceId } from "../core/kinds/system";
import { firstUnitsQuery, NO_KINDS } from "../core/units/lists";
import { groupId } from "./shape";
import { sliceUnits } from "./sliceUnits";

// Больше консоль заранее не читает
export const SLICE_READ_MAX = 1000;

/** Что срез прочитал до конца. */
export interface Fill {
  count: number;
  /** Узлы, под которыми есть объекты среза */
  inside: ReadonlySet<string>;
  /** Папки, в которых есть папки */
  nested: ReadonlySet<string>;
}

/** Где в срезе есть объекты; null — ещё не прочитано или их слишком много. */
export const useSliceFill = (slice: SliceId, group: Grouping, on = true): Fill | null =>
  useFill(slice, group, on).data ?? null;
/** Первого ответа ещё нет. Повтор после отказа — не то же: строки уже показаны. */
export function useSliceFilling(slice: SliceId, group: Grouping): boolean {
  const { isLoading, isFetched } = useFill(slice, group, true);
  return isLoading && !isFetched;
}

function useFill(slice: SliceId, group: Grouping, on: boolean) {
  const system = useSystem();
  const { kinds, can, limits } = system;
  const domainId = useDomainChoice();
  const layout = layoutOf(slice, group);
  const own = sliceUnits(kinds, slice);
  return useQuery({
    queryKey: ["units", "fill", slice, layout, domainId],
    enabled: on && own !== null && can("getTreePaths"),
    staleTime: 60_000,
    queryFn: async ({ client }): Promise<Fill | null> => {
      const of = { ...(domainId !== null && { domainId }) };
      const read = async (params: object) => client.query(firstUnitsQuery({ ...params, ...of }, SLICE_READ_MAX));
      const units = await read({ kind: own?.kinds.join(",") || NO_KINDS });
      if (!own || units.length > SLICE_READ_MAX) return null;
      const folders = await read({ implements: "core.folder/1" });
      const parts = Array.from({ length: Math.ceil(units.length / limits.idsMax) }, (_, i) =>
        units.slice(i * limits.idsMax, (i + 1) * limits.idsMax).map((u) => u.uid),
      );
      const pages = await Promise.all(parts.map((ids) => getTreePaths({ layout, ids: ids.join(",") })));
      const inside = new Set<string>();
      let count = 0;
      for (const { chains } of pages.flatMap((p) => p.items)) {
        const first = chains[0] ?? [];
        const last = first.at(-1);
        const above = first.slice(0, -1);
        if (
          !last ||
          !own.takes(
            last.kind,
            above.map((s) => s.kind),
          )
        )
          continue;
        count++;
        for (const chain of chains) {
          for (const s of chain.slice(0, -1)) inside.add(s.id);
          const [top, next] = chain;
          if (layout === "folders" && top && next && !isOf(system, next.kind, "core.folder/1"))
            inside.add(groupId("nofolder", top.id));
        }
      }
      return { count, inside, nested: new Set(folders.flatMap((f) => f.parentId ?? [])) };
    },
  });
}
