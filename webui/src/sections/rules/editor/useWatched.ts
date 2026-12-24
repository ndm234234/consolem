import { useQuery } from "@tanstack/react-query";
import type { RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import { allUnits } from "../../../core/units/lists";
import type { RuleWords } from "../words";

export const SYSTEM = "acfa";
export const under = (u: Unit, system: string, byId: ReadonlyMap<string, Unit>): boolean => {
  for (let at = u.parentId, n = 0; at && n < 16; n++) {
    if (at === system) return true;
    at = byId.get(at)?.parentId ?? null;
  }
  return false;
};

export interface Watched {
  /** uid устройств, чьи события ждёт правило (система раскрыта до единиц) */
  ids: string[];
  /** Те же uid по событиям правила, в их порядке */
  byTrigger: string[][];
  /** Единицы выбранных систем; пока данных нет — пусто */
  units: ReadonlyMap<string, Unit>;
  /** Выбранные системы и сколько их единиц слышит правило */
  systems: { uid: string; name: string; count: number }[];
  ready: boolean;
  /** Ещё читается; не прочиталось — уже нет */
  reading: boolean;
}
/**
 * Устройства, чьи события ждёт правило. Цель — система СКУД: считаем её единицы под видами события,
 * а не саму систему (прототип 177, F265).
 */
export function useWatchedUnits(c: Pick<RuleContent, "triggers">, words: RuleWords): Watched {
  const found = c.triggers.map((x) =>
    x.target && !x.target.fromEvent ? { x, devices: words.devices(x.target, words.eventKinds(x)) } : null,
  );
  // Дерево читаем, только когда выбрана система: у правил не про СКУД лишних чтений нет
  const kinds = [
    ...new Set(
      found.flatMap((f) =>
        f?.devices.some((u) => u.kind === SYSTEM) ? [SYSTEM, ...words.eventKinds(f.x).filter((k) => k !== SYSTEM)] : [],
      ),
    ),
  ];
  // Все страницы: по одной странице число объектов и камер было бы неверным
  const { data, isLoading } = useQuery({
    queryKey: ["units", "ruleWatchedTree", kinds],
    enabled: kinds.length > 0,
    staleTime: 10_000,
    queryFn: () => allUnits({ kind: kinds.join(",") }),
  });
  const byId = new Map((data ?? []).map((u) => [u.uid, u]));
  const systems: Watched["systems"] = [];
  const byTrigger = found.map((f): string[] => {
    if (!f) return [];
    const own = words.eventKinds(f.x);
    // Выбран шаблон: считаем только его единицы, сама система не в счёт (как в useStepUnits)
    const model = typeof f.x.match["model"] === "string" ? f.x.match["model"] : "";
    return f.devices.flatMap((d) => {
      if (d.kind !== SYSTEM) return [d.uid];
      const inner = (data ?? []).filter(
        (u) =>
          u.kind !== SYSTEM &&
          own.includes(u.kind) &&
          under(u, d.uid, byId) &&
          (!model || u.properties["model"] === model),
      );
      systems.push({ uid: d.uid, name: d.name, count: inner.length });
      return inner.length > 0 ? inner.map((u) => u.uid) : model ? [] : [d.uid];
    });
  });
  const ids = byTrigger.flat();
  return { ids, byTrigger, units: byId, systems, ready: data !== undefined || kinds.length === 0, reading: isLoading };
}

export function useWatched(c: Pick<RuleContent, "triggers">, words: RuleWords): number {
  const { ids, ready } = useWatchedUnits(c, words);
  return ready ? new Set(ids).size : 0;
}
