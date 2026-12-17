import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { unitsQuery } from "../../core/units/lists";

export const edgesQuery = unitsQuery({ implements: "vms.edge/1" });

/** Есть ли у камеры встроенное хранилище: под ней самой или под её регистратором. */
export function edgeOwners(edges: readonly Unit[]) {
  const owners = new Set(edges.map((e) => e.parentId));
  return (u: Unit) => owners.has(u.uid) || (u.parentId !== null && owners.has(u.parentId));
}
/** То же по ответу сервера; пока ответа нет — undefined. */
export function useHasEdge(enabled = true): ((unit: Unit) => boolean) | undefined {
  const { data } = useQuery({ ...edgesQuery, enabled });
  return data && edgeOwners(data);
}
