import { useQuery } from "@tanstack/react-query";
import type { RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds } from "../../../core/units/lists";
import type { UnitStep } from "../model";
import type { RuleWords } from "../words";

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
  const found = step?.target?.fromEvent
    ? content.start === "event"
      ? content.triggers.flatMap((x) =>
          x.target && !x.target.fromEvent ? words.devices(x.target, words.eventKinds(x)) : [],
        )
      : []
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
