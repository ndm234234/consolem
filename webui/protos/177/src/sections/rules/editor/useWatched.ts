import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import type { RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import type { RuleWords } from "../words";

export const SYSTEM = "acfa";
export const under = (u: Unit, system: string, byId: ReadonlyMap<string, Unit>): boolean => {
  for (let at = u.parentId, n = 0; at && n < 16; n++) {
    if (at === system) return true;
    at = byId.get(at)?.parentId ?? null;
  }
  return false;
};

/**
 * Устройства, чьи события ждёт правило. Цель — система СКУД: считаем её единицы под видами события,
 * а не саму систему (прототип 177, F265).
 */
export function useWatched(c: Pick<RuleContent, "triggers">, words: RuleWords): number {
  const found = c.triggers.map((x) =>
    x.target && !x.target.fromEvent ? { x, devices: words.devices(x.target, words.eventKinds(x)) } : null,
  );
  const kinds = [
    ...new Set(
      found.flatMap((f) =>
        f?.devices.some((u) => u.kind === SYSTEM) ? [SYSTEM, ...words.eventKinds(f.x).filter((k) => k !== SYSTEM)] : [],
      ),
    ),
  ];
  const { data } = useQuery({
    queryKey: ["units", "ruleWatchedTree", kinds],
    enabled: kinds.length > 0,
    staleTime: 10_000,
    queryFn: async () => (await listUnits({ kind: kinds.join(","), limit: 1000 })).items,
  });
  const byId = new Map((data ?? []).map((u) => [u.uid, u]));
  const ids = found.flatMap((f) => {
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
      return inner.length > 0 ? inner.map((u) => u.uid) : model ? [] : [d.uid];
    });
  });
  return new Set(ids).size;
}
