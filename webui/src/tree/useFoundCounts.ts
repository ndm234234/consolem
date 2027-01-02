import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useDomainChoice } from "../core/domain/domain";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitNode } from "../core/units/queries";
import { laidIn } from "./laid";
import { hasStatus } from "./nodeStatus";
import { searchKinds, statusKinds, useTreeFilter } from "./filter";

const PAGE = 100;
const PAGES = 5;

/** Сколько нашёл поиск в каждом срезе; null — не ищут или ещё ищем. */
export function useFoundCounts() {
  const system = useSystem();
  const domainId = useDomainChoice();
  const q = useTreeFilter((s) => s.q);
  const exactNumber = useTreeFilter((s) => s.exactNumber);
  const status = useTreeFilter((s) => s.status);
  const on = q !== "" || status !== null;
  const { data } = useQuery({
    queryKey: ["units", "foundCounts", domainId, q, exactNumber, status],
    enabled: on,
    queryFn: async ({ signal }) => {
      const asNode = (u: Unit) => {
        const profiles = system.kinds.get(u.kind)?.implements;
        return { ...unitNode(u), ...(profiles && { implements: profiles }) };
      };
      const kinds: string[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < PAGES; i++) {
        const page = await listUnits(
          {
            kind: searchKinds(system.kinds, "any").join(","),
            ...(q && { q }),
            ...(status && { status: status.split(":")[0] ?? status }),
            limit: PAGE,
            ...(exactNumber && { fields: "short" }),
            ...(domainId !== null && { domainId }),
            ...(cursor !== undefined && { cursor }),
          },
          { signal },
        );
        kinds.push(...page.items.filter((u) => !status || hasStatus(asNode(u), status)).map((u) => u.kind));
        cursor = page.nextCursor;
        if (cursor === undefined) break;
      }
      return { kinds, more: cursor !== undefined };
    },
  });
  if (!on || !data) return null;
  return (slice: string) => {
    // Состояние хранилищ и детекторов их числа не меняет
    if (q === "" && (slice === "arch" || slice === "det")) return null;
    const asked = status ? statusKinds(system.kinds, slice) : searchKinds(system.kinds, slice);
    const own = new Set(asked.filter(laidIn(system, slice)));
    const n = data.kinds.filter(
      (k) =>
        own.has(k) &&
        !(status && slice !== "det" && isOf(system, k, "vms.detector/1")) &&
        (slice !== "srv" || isOf(system, k, "vms.server/1")),
    ).length;
    return { n, more: data.more };
  };
}
