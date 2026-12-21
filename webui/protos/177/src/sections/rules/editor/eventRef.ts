import type { Reference, RuleContent, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useReference } from "../queries";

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

/** Событие правила — об объекте СКУД, охраны или АСУ ТП: у такого объекта есть камеры. */
export const hasUnitEvent = (content: Pick<RuleContent, "start" | "triggers">): boolean =>
  content.start === "event" && content.triggers.some((x) => x.event === "unit");

/** Камера объекта из события годится каждому действию, которое есть у камеры: и «Показать на видеостене». */
export const eventRefFits = (content: Pick<RuleContent, "start" | "triggers">, kinds: readonly string[]): boolean =>
  kinds.includes("camera") && hasUnitEvent(content);
