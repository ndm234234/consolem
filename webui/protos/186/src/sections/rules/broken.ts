import type { Rule, RuleFire } from "../../core/api/gen/contract.schemas";
import { isMuted, modeOf } from "./model";
import { realFires } from "./useFires";

export interface BrokenRule {
  rule: Rule;
  /** Последний запуск: он закончился отказом */
  last: RuleFire;
  bad: number;
}
const failed = (f: RuleFire) => f.steps.some((s) => s.state === "fail");

/**
 * Правила, которые не работают сейчас: последний запуск закончился отказом. Прежний отказ, после которого правило
 * сработало, сюда не входит. Пропущенный запуск ничего не доказывает: действий в нём не было.
 */
export function brokenRules(rules: readonly Rule[], fires: ReadonlyMap<string, RuleFire[]>, now: number): BrokenRule[] {
  return rules
    .filter((r) => modeOf(r) === "work" && !isMuted(r, now))
    .flatMap((rule) => {
      const list = realFires(fires.get(rule.id)).filter((f) => f.result !== "skip" && f.result !== "waiting");
      const last = list.toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
      return last && failed(last) ? [{ rule, last, bad: list.filter(failed).length }] : [];
    })
    .toSorted((a, b) => Date.parse(b.last.at) - Date.parse(a.last.at));
}
