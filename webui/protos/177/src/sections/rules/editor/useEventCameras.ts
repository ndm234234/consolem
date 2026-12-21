import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import type { RuleWords } from "../words";
import { useWatchedUnits } from "./useWatched";

export interface EventCameras {
  all: number;
  withCamera: number;
}
/**
 * Сколько объектов события правила имеют камеру (прототип 177). Считаются только события `unit`:
 * у других событий камеру объекта по ссылке сервер не ищет. Нет данных или нет целей — null.
 */
export function useEventCameras(c: Pick<RuleContent, "triggers">, words: RuleWords): EventCameras | null {
  const { ids, units, ready } = useWatchedUnits({ triggers: c.triggers.filter((x) => x.event === "unit") }, words);
  if (!ready || ids.length === 0) return null;
  const all = new Set(ids);
  const read = [...all].map((id) => units.get(id));
  // Объект, которого нет среди прочитанных, не считаем: лучше прежняя подсказка, чем неверное число
  if (read.some((u) => u === undefined)) return null;
  const withCamera = read.filter((u) => {
    const cams = u?.properties["cameras"];
    return Array.isArray(cams) && cams.length > 0;
  }).length;
  return { all: all.size, withCamera };
}
