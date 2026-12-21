import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { eventOf } from "../catalog";
import { rangeOf, sampleMatch } from "../eventFields";
import type { RuleWords } from "../words";
import type { Template } from "./unitSpec";

type Match = RuleTrigger["match"];
/**
 * Событие, от которого правило сработает (прототип 177): к примеру общих полей добавлены детали шаблона —
 * число из диапазона (середина), текст из «содержит» (sampleMatch). Событие не `unit` — как прежде.
 */
export function triggerSample(
  words: RuleWords,
  x: Pick<RuleTrigger, "event" | "kinds" | "match">,
  templates: ReadonlyMap<string, Template>,
): Match {
  const base = sampleMatch(eventOf(words.events, x), x.match);
  if (x.event !== "unit") return base;
  const model = x.match["model"];
  const params = (typeof model === "string" ? templates.get(model)?.eventParams : undefined) ?? [];
  return Object.fromEntries(
    Object.entries(base).flatMap(([key, v]): [string, unknown][] => {
      const p = params.find((q) => q.key === key);
      if (!p || p.type !== "number" || !isRecord(v)) return [[key, v]];
      const { min, max } = rangeOf(v);
      const at = min !== undefined && max !== undefined ? (min + max) / 2 : (min ?? max);
      if (at === undefined) return [];
      const whole = [min, max].every((n) => n === undefined || Number.isInteger(n));
      return [[key, whole ? Math.round(at) : Math.round(at * 10) / 10]];
    }),
  );
}
