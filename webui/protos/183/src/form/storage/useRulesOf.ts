import { useQuery } from "@tanstack/react-query";
import { getTreePaths } from "../../core/api/gen/contract";
import type { Rule, Unit } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import { rulesQuery, useWithNames } from "../../core/rules";
import { isOf } from "../../core/kinds/abilities";
import { asEvents, isDetectorEvent } from "../detectors/events";
import { asFields } from "../schema";
import { recordAction, recordArchives, recordsMotion, type Places } from "./rules";

export interface RecordingRule {
  rule: Rule;
  action: "record" | "replicate";
  /** Пишет по движению: этого ждёт режим «По движению» */
  motion: boolean;
  /** Куда пишет; "" — в основное хранилище камеры */
  archives: string[];
}

/** Все правила автоматизации. */
export function useRules(): Rule[] {
  const { can } = useSystem();
  const rules = useQuery({ ...rulesQuery, enabled: can("listRules"), staleTime: 30_000 });
  return useWithNames(rules.data) ?? [];
}

/** Правила, которые пишут камеру или забирают её записи. */
export function useRulesOf(cameras: readonly Unit[], never?: ReadonlySet<string>): (uid: string) => RecordingRule[] {
  const rules = useRules();
  const system = useSystem();
  const byKind = [...system.kinds.values()]
    .filter((k) => isOf(system, k.kind, "vms.detector/1"))
    .map((k) => asEvents(asFields(k.schema)));
  const above = useAbove(rules.length ? cameras.map((c) => c.uid) : []);
  const byUid = new Map(cameras.map((c) => [c.uid, c]));
  return (uid) => {
    const camera = byUid.get(uid);
    if (!camera) return [];
    const places = placesOf(camera, above.get(uid) ?? []);
    const detectors = camera.status?.observed?.["detectorKinds"];
    const silent = Array.isArray(detectors) && !detectors.length;
    return rules.flatMap((full) => {
      // Камера без детекторов события детектора не пришлёт
      const rule = silent
        ? { ...full, triggers: full.triggers.filter((x) => !byKind.some((k) => isDetectorEvent(x.event, k))) }
        : full;
      const action = recordAction(rule, uid, places, never);
      return action
        ? [
            {
              rule,
              action,
              motion: recordsMotion(rule, uid, places),
              archives: recordArchives(rule, uid, places, never),
            },
          ]
        : [];
    });
  };
}

/** Где объект: до правила доходит и папка, и всё над ней. */
export function usePlaces(unit: Unit): Places {
  return placesOf(unit, useAbove([unit.uid]).get(unit.uid) ?? []);
}

function placesOf(unit: Unit, above: readonly string[]): Places {
  const { serverId } = unit.properties;
  const own = [unit.uid, unit.parentId, unit.domainId, serverId].filter((x): x is string => typeof x === "string");
  return new Set([...own, ...(unit.folders ?? []), ...above]);
}

// Правило называет и папку, в которой лежит папка камеры
function useAbove(uids: readonly string[]): ReadonlyMap<string, string[]> {
  const { can, layouts, limits } = useSystem();
  const layout = layouts[0]?.id ?? "";
  const paths = useQuery({
    queryKey: ["paths", layout, ...uids],
    enabled: layout !== "" && can("getTreePaths") && uids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const parts: string[][] = [];
      for (let i = 0; i < uids.length; i += limits.idsMax) parts.push(uids.slice(i, i + limits.idsMax));
      return Promise.all(parts.map((ids) => getTreePaths({ layout, ids: ids.join(",") })));
    },
  });
  const items = (paths.data ?? []).flatMap((p) => p.items);
  return new Map(items.map((i) => [i.id, i.chains.flat().map((n) => n.id)]));
}
