import type { Unit } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { archiveSpec } from "../../form/storage/archive";
import { rowsOf, sourcesOf } from "../../form/storage/recording";
import { useHasEdge } from "../../form/storage/useHasEdge";

/** Скольким камерам есть откуда забирать записи и всем ли — со встроенного хранилища. */
export function useReplicaSources(units: readonly Unit[], archives: readonly Unit[]) {
  const system = useSystem();
  const hasEdge = useHasEdge() ?? (() => false);
  const isSource = (id: string) => {
    const archive = archives.find((a) => a.uid === id);
    return archive !== undefined && archiveSpec(system, archive.kind).replicaSource;
  };
  const able = units.filter((u) => {
    const rows = rowsOf(u.properties, u);
    const [main] = rows;
    if (!main) return hasEdge(u);
    const context = { hasEdge: hasEdge(u), mainStream: "main", isSource, modes: () => [] };
    return sourcesOf(rows, main, context).length > 0;
  });
  return { n: able.length, byEdge: units.every(hasEdge) };
}
