import type { Reference, RuleContent, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useReference } from "../queries";
import { STEPS } from "../stepTable";

/** Камера объекта из события: цель с `fromEvent: true` и `eventRef: "cameras"` (прототип 177, раунд 2). */
export const EVENT_REF = "cameras";

export const isEventRef = (x: RuleTarget | null | undefined): boolean => !!x?.fromEvent && x.eventRef === EVENT_REF;

/** Цель «Устройство из события», без камеры объекта */
export const withoutEventRef = (x: RuleTarget): RuleTarget => ({
  include: x.include,
  exclude: x.exclude,
  gone: x.gone,
  fromEvent: x.fromEvent,
});
export const eventRefTarget = (x: RuleTarget): RuleTarget => ({ ...x, fromEvent: true, eventRef: EVENT_REF });

/** Система объявила имя: Reference.ruleTargets.eventRefs. */
export const canEventRef = (reference: Reference | undefined): boolean =>
  reference?.ruleTargets.eventRefs?.includes(EVENT_REF) === true;
export const useCanEventRef = () => canEventRef(useReference());

/** Камера объекта из события годится командам камеры и «Поднять тревогу», если событие правила — об объекте СКУД. */
export function eventRefFits(content: Pick<RuleContent, "start" | "triggers">, action: string): boolean {
  const group = STEPS[action]?.group;
  return (
    (group === "camera" || group === "alarm") &&
    content.start === "event" &&
    content.triggers.some((x) => x.event === "unit")
  );
}
