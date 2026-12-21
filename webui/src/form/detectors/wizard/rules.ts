import type { Rule, RuleAction, RuleCreate, RuleTrigger, RuleWrite } from "../../../core/api/gen/contract.schemas";
import type { DetectorEvent } from "../events";
import type { RuleChoice } from "./draft";
import { sameEvent } from "./plan";

const at = (uids: readonly string[]): RuleTrigger["target"] => ({
  include: uids.map((uid) => ({ uid })),
  exclude: [],
  gone: [],
  fromEvent: false,
});
const onCamera = (action: string, params: Record<string, unknown>): RuleAction => ({
  type: "unitAction",
  action,
  // Камера, на которой сработал детектор
  target: { include: [], exclude: [], gone: [], fromEvent: true },
  params,
});

export interface NewRule {
  name: string;
  owner: string;
  /** Вид камеры */
  kind: string;
  event: DetectorEvent;
  cameras: readonly string[];
}
/** Новое правило: событие детектора — запись, а с ней и тревога. */
export function ruleOf(
  { name, owner, kind, event, cameras }: NewRule,
  { mode, minutes, archive, own }: RuleChoice,
): RuleCreate {
  const record = onCamera("record", {
    ...(minutes === null ? { duration: "event" } : { duration: "min", minutes }),
    ...(archive && { archive }),
  });
  return {
    name,
    owner,
    enabled: true,
    logOnly: false,
    logOnlySince: null,
    start: "event",
    runMode: "always",
    operatorMenu: false,
    ratePerMinute: 6,
    windowSec: 0,
    runAt: null,
    repeat: "skip",
    triggers: [{ source: "unit", kinds: [kind], event: event.event, target: at(cameras), match: event.match }],
    conditions: [],
    steps: mode === "alarm" ? [record, onCamera("alarm", { priority: "normal", text: "" })] : [record],
    purpose: "",
    serverId: null,
    runAsRoleId: null,
    allowChain: true,
    ...(mode === "custom" && own),
  };
}

/** Новый детектор на камере: uid из итога операции (OperationItem.createdId). */
export interface Made {
  camera: string;
  detector: string;
}
/** Правило по событию other (прототип 152): событие other поднимает любой детектор камеры, поэтому правило слушает
 * только новые детекторы — по событию на каждый (match.detector), и хватает любого из них. Создаётся после детекторов. */
export function lateRuleOf(base: NewRule, choice: RuleChoice, made: readonly Made[]): RuleCreate {
  const rule = ruleOf(base, choice);
  const [first] = rule.triggers;
  if (!first) return rule;
  return {
    ...rule,
    // Без связки сервер ждёт все события сразу и требует окно: 422 rule.noWindow
    ...(made.length > 1 && { whenLogic: "any" }),
    triggers: made.map(({ camera, detector }) => ({
      ...first,
      target: at([camera]),
      match: { ...base.event.match, detector },
    })),
  };
}

/** Правило слушает и детекторы, которые создал повтор: у каждого своё событие. Что в правиле с тех пор изменили — остаётся. */
export function withMade(rule: Rule, made: readonly Made[]): RuleWrite {
  const [first] = rule.triggers;
  const heard = new Set(rule.triggers.map((x) => x.match["detector"]));
  const more = first ? made.filter((m) => !heard.has(m.detector)) : [];
  return {
    ...writeOf(rule),
    ...(rule.triggers.length + more.length > 1 && { whenLogic: "any" as const }),
    triggers: [
      ...rule.triggers,
      ...more.flatMap(({ camera, detector }) =>
        first ? [{ ...first, target: at([camera]), match: { ...first.match, detector } }] : [],
      ),
    ],
  };
}

/** Правило, которое уже ждёт событие такого детектора. */
export const suits = ({ start, triggers }: Rule, events: readonly DetectorEvent[]) =>
  start === "event" && triggers.some((x) => x.target !== null && events.some((e) => sameEvent(e, x)));

// Этого сервер в правке правила не ждёт
const OWN: ReadonlySet<string> = new Set<keyof Rule>([
  "id",
  "createdAt",
  "createdBy",
  "changedAt",
  "changedBy",
  "mute",
  "order",
  "version",
  "status",
]);
/** Правило так, как его ждёт правка. */
export const writeOf = (rule: Rule) =>
  Object.fromEntries(Object.entries(rule).filter(([name]) => !OWN.has(name))) as unknown as RuleWrite;

/** То же правило с новыми камерами; null — все камеры в нём уже есть. */
export function withCameras(
  rule: Rule,
  events: readonly DetectorEvent[],
  cameras: readonly string[],
): RuleWrite | null {
  const triggers = rule.triggers.map((x) => {
    const { target } = x;
    if (!target || !events.some((e) => sameEvent(e, x))) return x;
    const named = new Set(target.include.map((i) => i.uid));
    const more = cameras.filter((uid) => !named.has(uid));
    return more.length
      ? { ...x, target: { ...target, include: [...target.include, ...more.map((uid) => ({ uid }))] } }
      : x;
  });
  if (triggers.every((x, i) => x === rule.triggers[i])) return null;
  return { ...writeOf(rule), triggers };
}

/** Правило этого детектора (прототип 153): один детектор на одной камере и «Записывать видео» или «…и поднять тревогу» —
 * правило с match.detector нового детектора, после операции. */
export const ownDetRule = (
  { mode }: Pick<RuleChoice, "mode">,
  { fit, events }: { fit: readonly unknown[]; events: readonly unknown[] },
) => (mode === "record" || mode === "alarm") && fit.length === 1 && events.length > 0;
