import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import type { RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds } from "../../../core/units/lists";
import type { UnitStep } from "../model";
import type { RuleWords } from "../words";
import { SYSTEM, under } from "./useWatched";

/** Столько единиц цели читаем: цель из тысяч единиц одним запросом не читают */
export const MOST_UNITS = 100;

export interface StepUnits {
  /** Прочитанные единицы цели; null — их нет или ещё не пришли */
  units: Unit[] | null;
  /** Единиц нет, потому что цели нет, цель — «Устройство из события» без устройств, или их больше ста */
  none: boolean;
}
/**
 * Единицы, над которыми работает шаг «Команда единицы». «Устройство из события» — единицы из целей триггеров,
 * чьё событие даёт шагу объект (прототип 177, F251).
 */
export function useStepUnits(
  step: UnitStep | null,
  content: Pick<RuleContent, "start" | "triggers">,
  words: RuleWords,
) {
  const system = useSystem();
  const kinds = step ? words.actionKinds(step.action) : [];
  const fromEvent = step?.target?.fromEvent === true && content.start === "event";
  const own = fromEvent
    ? content.triggers.flatMap((x) =>
        x.target && !x.target.fromEvent ? [{ x, devices: words.devices(x.target, words.eventKinds(x)) }] : [],
      )
    : [];
  // Цель события — система СКУД: объект события лежит под ней, сама система — только без шаблона
  const treeKinds = [
    ...new Set(
      own.flatMap((f) =>
        f.devices.some((u) => u.kind === SYSTEM) ? [SYSTEM, ...words.eventKinds(f.x).filter((k) => k !== SYSTEM)] : [],
      ),
    ),
  ];
  const { data: tree } = useQuery({
    queryKey: ["units", "ruleStepTree", treeKinds],
    enabled: treeKinds.length > 0,
    staleTime: 10_000,
    queryFn: async () => (await listUnits({ kind: treeKinds.join(","), limit: 1000 })).items,
  });
  const byId = new Map((tree ?? []).map((u) => [u.uid, u]));
  const found = step?.target?.fromEvent
    ? own.flatMap(({ x, devices }) => {
        const model = typeof x.match["model"] === "string" ? x.match["model"] : "";
        const inside = words.eventKinds(x);
        return devices.flatMap((d) => {
          if (d.kind !== SYSTEM) return [d];
          const below = (tree ?? []).filter(
            (u) =>
              u.kind !== SYSTEM &&
              inside.includes(u.kind) &&
              under(u, d.uid, byId) &&
              (!model || u.properties["model"] === model),
          );
          return model ? below : [d, ...below];
        });
      })
    : step?.target
      ? words.devices(step.target, kinds)
      : [];
  const uids = [...new Set(found.filter((u) => kinds.includes(u.kind)).map((u) => u.uid))];
  const asked = uids.length > MOST_UNITS ? [] : uids;
  const { data } = useQuery({
    queryKey: ["units", "ruleStepUnits", asked],
    enabled: asked.length > 0,
    staleTime: 10_000,
    queryFn: () => unitsByIds(asked, system.limits.idsMax),
  });
  const result: StepUnits = { units: asked.length > 0 && data ? data : null, none: asked.length === 0 };
  return result;
}
