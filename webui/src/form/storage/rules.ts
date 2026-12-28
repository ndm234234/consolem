import type { Rule, RuleStep, RuleTarget } from "../../core/api/gen/contract.schemas";

/** Где камера: она сама, её папки, сервер, домен. */
export type Places = ReadonlySet<string>;

export const reaches = (target: RuleTarget | null | undefined, uid: string, places: Places) =>
  !!target && !target.exclude.includes(uid) && target.include.some((i) => places.has(i.uid));

/** Все шаги правила. Шаг бывает внутри вопроса или проверки: ветки «да» и «нет». */
export const flatSteps = (list: readonly RuleStep[]): RuleStep[] =>
  list.flatMap((s) => {
    const { yes = [], no = [] } = s as { yes?: RuleStep[]; no?: RuleStep[] };
    return [s, ...flatSteps(yes), ...flatSteps(no)];
  });

// «Устройство из события»: действие получает камера, если на неё и событие
type Events = ReadonlySet<string>;
const found = (rule: Rule, action: string, uid: string, places: Places, never?: Events) =>
  flatSteps(rule.steps).filter(
    (s) =>
      "action" in s &&
      s.action === action &&
      (s.target?.fromEvent === true
        ? rule.triggers.some((t) => !never?.has(t.event) && reaches(t.target, uid, places))
        : reaches(s.target, uid, places)),
  );
const steps = (...args: Parameters<typeof found>) => found(...args).length > 0;

/** В какие хранилища правило пишет камеру; "" — в её основное. */
export const recordArchives = (rule: Rule, uid: string, places: Places, never?: Events): string[] =>
  found(rule, "record", uid, places, never).map((s) => {
    const archive = "params" in s ? (s.params as Record<string, unknown>)["archive"] : undefined;
    return typeof archive === "string" ? archive : "";
  });

/** Что правило делает с записью камеры: пишет, забирает с карты памяти или ничего. never — события, которых у неё не бывает. */
export function recordAction(rule: Rule, uid: string, places: Places, never?: Events): "record" | "replicate" | null {
  if (steps(rule, "record", uid, places, never)) return "record";
  return steps(rule, "replicate", uid, places, never) ? "replicate" : null;
}

/** Правило пишет камеру по движению. */
export const recordsMotion = (rule: Rule, uid: string, places: Places) =>
  rule.enabled &&
  !rule.logOnly &&
  rule.start === "event" &&
  rule.triggers.some((t) => t.event === "motion" && reaches(t.target, uid, places)) &&
  steps(rule, "record", uid, places);

/** Куда и на какую глубину правило копирует удержанные записи этого хранилища; null — не копирует. */
export function heldCopy(rule: Rule, archiveId: string): { to: string | null; depthSec: number | null } | null {
  for (const s of flatSteps(rule.steps)) {
    if (!("params" in s) || !("action" in s) || s.action !== "replicateFrom") continue;
    const { heldOnly, sourceId, depthSec } = s.params as Record<string, unknown>;
    if (heldOnly === true && sourceId === archiveId)
      return { to: s.target?.include[0]?.uid ?? null, depthSec: typeof depthSec === "number" ? depthSec : null };
  }
  return null;
}
