import type { Rule, RuleCondition, RuleTrigger, RuleWaitEvent, UnitKind } from "../../core/api/gen/contract.schemas";
import { flatSteps, reaches, type Places } from "../storage/rules";

type Values = Readonly<Record<string, unknown>>;
/** Как правило использует камеру; code — событие или команда вида. */
export type Use =
  | { what: "event" | "wait" | "action" | "fromEvent"; code: string; values: Values }
  | { what: "condition"; code: string; condition: RuleCondition };

/** Где в правиле камера: названа сама, её папка, сервер или домен. */
export function usesOf(rule: Rule, kind: UnitKind, uid: string, places: Places): Use[] {
  // Событие сервера ловят тем же доменом, что и событие камеры: камера тут ни при чём
  const fires = ({ event, kinds, target }: RuleTrigger) =>
    (kinds?.includes(kind.kind) ?? kind.events?.some((e) => e.id === event) === true) && reaches(target, uid, places);
  const uses: Use[] = [];
  for (const x of rule.triggers) if (fires(x)) uses.push({ what: "event", code: x.event, values: x.match });
  // Условие — о камерах: вход и выход оно касается, только если назвало их само
  const isCamera = kind.implements?.includes("vms.camera/1") === true;
  const named = (c: RuleCondition) => c.target?.include.some((i) => i.uid === uid) === true;
  for (const c of rule.conditions)
    if (isCamera ? reaches(c.target, uid, places) : named(c))
      uses.push({ what: "condition", code: c.kind, condition: c });
  for (const s of flatSteps(rule.steps)) {
    if ("control" in s) {
      if (s.control !== "waitEvent") continue;
      const { event, moreEvents = [] } = s as RuleWaitEvent;
      for (const x of [event, ...moreEvents]) if (fires(x)) uses.push({ what: "wait", code: x.event, values: x.match });
      continue;
    }
    if (!("type" in s) || !kind.actions?.some((a) => a.id === s.action)) continue;
    const step = { code: s.action, values: s.params as Values };
    if (reaches(s.target, uid, places)) uses.push({ what: "action", ...step });
    else if (s.target?.fromEvent && rule.triggers.some(fires)) uses.push({ what: "fromEvent", ...step });
  }
  return uses;
}
