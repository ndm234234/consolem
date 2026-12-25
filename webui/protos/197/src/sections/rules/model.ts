import type {
  Rule,
  RuleAbort,
  RuleAction,
  RuleAfter,
  RuleAsk,
  RuleCheck,
  RuleContent,
  RuleEscalate,
  RuleLoop,
  RuleLoopJump,
  RuleRunWork,
  RuleRunWorkOn,
  RuleStep,
  RuleTarget,
  RuleTrigger,
  RuleWait,
  RuleWaitEvent,
} from "../../core/api/gen/contract.schemas";
import { isDetRule } from "../../form/detectors/detRule";

export { contentOf, emptyRule } from "../../core/ruleContent";

export type UnitStep = Extract<RuleAction, { type: "unitAction" }>;
export type SystemStep = Extract<RuleAction, { source: string }>;
export type ControlStep =
  | RuleWait
  | RuleWaitEvent
  | RuleAsk
  | RuleEscalate
  | RuleCheck
  | RuleAfter
  | RuleAbort
  | RuleRunWork
  | RuleLoop
  | RuleLoopJump;
type BranchStep = RuleWaitEvent | RuleAsk | RuleCheck | RuleAfter;

export const isControl = (s: RuleStep): s is ControlStep => "control" in s;
export const isUnitStep = (s: RuleStep): s is UnitStep => "type" in s && s.type === "unitAction";
export const isSystemStep = (s: RuleStep): s is SystemStep => !isControl(s) && !isUnitStep(s);
/** Ветки «да» и «нет». У «Дождаться конца предыдущего шага» они бывают не всегда */
export const hasBranches = (s: RuleStep): s is BranchStep => isControl(s) && ("yes" in s || "no" in s);
/** События, которых ждёт шаг: любое из них кончает ожидание */
export const stepEvents = (s: RuleWaitEvent): RuleTrigger[] => [s.event, ...(s.moreEvents ?? [])];
/** Сколько событий ждёт один шаг, вместе с первым */
export const WAIT_EVENTS_MAX = 8;
/** Событие ещё не выбрали */
export const NO_EVENT: RuleTrigger = { source: "unit", event: "", target: null, match: {} };
export function withEvents(s: RuleWaitEvent, [event = NO_EVENT, ...more]: readonly RuleTrigger[]): RuleWaitEvent {
  const next = { ...s, event };
  delete next.moreEvents;
  return more.length ? { ...next, moreEvents: more } : next;
}
/** Ждать без ограничения времени */
export const isNoLimit = (s: RuleStep): boolean => "noLimit" in s && s.noLimit === true;
/** Срока нет — ветки «не дождались» тоже нет: её шаги уходят */
export function withNoLimit<T extends RuleWaitEvent | RuleAfter>(s: T, on: boolean): T {
  const next = { ...s };
  delete next.noLimit;
  return on ? { ...next, noLimit: true, ...(s.no?.length && { no: [] }) } : next;
}

/** Ветка шага: ответ, исход работы, тело цикла */
export type BranchKey = "yes" | "no" | keyof RuleRunWorkOn | "steps" | "onExhausted";
/** Ветки «да» и «нет». Срока нет — ветки «не дождались» тоже нет; шаги в ней показываем: их убирает человек */
export function yesNo(s: BranchStep): ["yes" | "no", RuleStep[]][] {
  const { yes = [], no = [] } = s;
  return isNoLimit(s) && !no.length
    ? [["yes", yes]]
    : [
        ["yes", yes],
        ["no", no],
      ];
}
/** Ветки шага по порядку, со вложенными шагами. */
export function branchesOf(s: RuleStep): [key: BranchKey, steps: RuleStep[]][] {
  if (hasBranches(s)) return yesNo(s);
  if (!isControl(s)) return [];
  if (s.control === "runWork") return Object.entries(s.on ?? {}) as [keyof RuleRunWorkOn, RuleStep[]][];
  if (s.control !== "loop") return [];
  return [["steps", s.steps], ...(s.onExhausted ? [["onExhausted", s.onExhausted] as [BranchKey, RuleStep[]]] : [])];
}
/** Сценарий задачи (с 0.85.0): свой ход — папка work/ */
export const isScenario = (r: Pick<RuleContent, "start">) => r.start === "work";

/** Вложенность веток, когда система её не назвала (reference.limits.ruleDepth) */
export const DEPTH_MAX = 2;
/** Предел ожидания шага: час. Дольше — «без ограничения» */
export const WAIT_MAX = 3600;
/** Действие над большим числом устройств — с предупреждением */
export const WIDE = 20;
export const NO_TARGET: RuleTarget = { include: [], exclude: [], gone: [], fromEvent: false };
export const FROM_EVENT: RuleTarget = { ...NO_TARGET, fromEvent: true };

export const isEmptyTarget = (t: RuleTarget | null | undefined) =>
  !t || (!t.include.length && !t.gone.length && !t.fromEvent);

/** «Устройство из события» к месту: правило по событию, и событие идёт от устройства одного из видов `own` */
export const sourceFits = (
  c: Pick<RuleContent, "start" | "triggers">,
  own: readonly string[],
  eventKinds: (x: RuleTrigger) => readonly string[],
) => c.start === "event" && c.triggers.some((x) => eventKinds(x).some((k) => own.includes(k)));

export type RuleMode = "off" | "watch" | "work";
export const modeOf = (r: Pick<Rule, "enabled" | "logOnly">): RuleMode =>
  !r.enabled ? "off" : r.logOnly ? "watch" : "work";
/** «Выключить» не трогает «Только журнал»: после включения правило прежнее. */
export const modeSet = (mode: RuleMode): { enabled: boolean; logOnly?: boolean } =>
  mode === "off" ? { enabled: false } : { enabled: true, logOnly: mode === "watch" };

/** Окно сбора событий нужно, только когда ждут все события, а их больше одного. */
export function withTriggers(c: RuleContent, triggers: RuleTrigger[]): RuleContent {
  return withWindow({ ...c, triggers });
}
export function withWindow(c: RuleContent): RuleContent {
  const needed = c.triggers.length > 1 && c.whenLogic !== "any";
  return { ...c, windowSec: needed ? c.windowSec || 30 : 0 };
}

/** Уточнение события. Запись — из выбранного списка, а «нет ни в одном списке» — без списка: иначе сервер откажет. */
export function withMatch(match: RuleTrigger["match"], name: string, value: unknown): RuleTrigger["match"] {
  const drop = value === "none" && name === "presence" ? ["listId", "entryId"] : name === "listId" ? ["entryId"] : [];
  return Object.fromEntries(
    Object.entries({ ...match, [name]: value }).filter(([key, v]) => v !== undefined && !drop.includes(key)),
  );
}

/** Все шаги правила подряд, со вложенными. */
export function allSteps(steps: readonly RuleStep[]): RuleStep[] {
  return steps.flatMap((s) => [s, ...branchesOf(s).flatMap(([, inner]) => allSteps(inner))]);
}
/** Сколько веток над шагом; шага в списке нет — null */
export function depthOfStep(steps: readonly RuleStep[], step: RuleStep, depth = 0): number | null {
  if (steps.includes(step)) return depth;
  for (const s of steps)
    for (const [, inner] of branchesOf(s)) {
      const at = depthOfStep(inner, step, depth + 1);
      if (at !== null) return at;
    }
  return null;
}
/** Сколько шагов пропадёт вместе с этим. */
export const nestedCount = (s: RuleStep) => allSteps([s]).length - 1;

/** Те же значения без названных полей. */
export const without = (values: Readonly<Record<string, unknown>>, ...ids: string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([id]) => !ids.includes(id)));

/** Значение поля текстом; не простое или пусто — пустая строка. */
export const plain = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";

export function moved<T>(list: readonly T[], i: number, by: number): T[] {
  const item = list[i];
  if (item === undefined || !(i + by in list)) return [...list];
  return list.toSpliced(i, 1).toSpliced(i + by, 0, item);
}

export function targetsOf(c: RuleContent): (RuleTarget | null | undefined)[] {
  return [
    ...c.triggers.map((t) => t.target),
    ...c.conditions.map((x) => x.target),
    ...allSteps(c.steps).flatMap((s) => {
      if (isUnitStep(s)) return [s.target];
      if (!isControl(s)) return [];
      if (s.control === "waitEvent") return stepEvents(s).map((x) => x.target);
      return "target" in s ? [s.target] : [];
    }),
  ];
}
/** Имена удалённых устройств, на которые ссылается правило. */
export const goneNames = (c: RuleContent): string[] => [...new Set(targetsOf(c).flatMap((x) => x?.gone ?? []))];
/** Цели, которых сервер не нашёл: области и отдельные устройства. */
export function lostTargets(c: RuleContent, missing: ReadonlySet<string>) {
  const lost = targetsOf(c)
    .flatMap((x) => x?.include ?? [])
    .filter((i) => missing.has(i.uid));
  return { areas: lost.flatMap((i) => i.area ?? []), device: lost.some((i) => i.area === undefined) };
}
// Поля, где записан объект: уточнение события и параметры команды
const UNIT_FIELDS = [
  "detector",
  "listId",
  "sourceId",
  "archive",
  "archiveId",
  "cameraIds",
  "exportAgent",
  "tracks",
  "notifier",
  "attachCameraId",
  "attachArchive",
  "speakerId",
  "mapId",
];
function fieldUnits(values: Readonly<Record<string, unknown>>): string[] {
  const named = UNIT_FIELDS.flatMap((name) => values[name]);
  const ends = Array.isArray(values["endEvents"])
    ? (values["endEvents"] as { deviceId?: string }[]).map((e) => e.deviceId)
    : [];
  return [...named, ...ends].filter((v): v is string => typeof v === "string" && v !== "");
}
function controlUnits(s: ControlStep): string[] {
  if (s.control === "waitEvent") return stepEvents(s).flatMap((x) => fieldUnits(x.match));
  if (s.control === "runWork") return s.kind ? [s.kind] : [];
  return s.control === "check" ? fieldUnits(s.params ?? {}) : [];
}
/** Объекты, которые правило называет: их имена читают с сервера. */
export function unitIds(contents: readonly RuleContent[]): string[] {
  const ids = contents.flatMap(targetsOf).flatMap((t) => (t ? [...t.include.map((i) => i.uid), ...t.exclude] : []));
  const inFields = contents.flatMap((c) => [
    ...c.triggers.flatMap((t) => fieldUnits(t.match)),
    ...allSteps(c.steps).flatMap((s) =>
      isControl(s) ? controlUnits(s) : fieldUnits(isUnitStep(s) ? s.params : { ...s }),
    ),
  ]);
  return [...new Set([...ids, ...inFields])].sort();
}

/** У правила ошибка: сервер его не исполнит. */
export const isBroken = (r: Rule) => r.status?.state === "refused" || r.status?.state === "unfit";
export const isMuted = (r: Rule, now: number) => r.mute !== null && Date.parse(r.mute.until) > now;

/** Карточка, у которой показать ошибку сервера. */
export type ErrorPlace = "rule" | "triggers" | "conditions" | "steps" | "passport";
export function errorPlace(field: string | undefined, issue: string): ErrorPlace {
  const where = (field ?? "").replace(/^\//, "").split(/[./]/)[0];
  if (where === "triggers" || where === "start" || where === "match" || where === "runAt") return "triggers";
  if (where === "conditions" || where === "steps") return where;
  if (where === "serverId" || where === "runAsRoleId" || where === "labels") return "passport";
  if (/^(trigger\.|rule\.(noTrigger|noWindow|extraWindow|noRunAt|noEvery))/.test(issue)) return "triggers";
  if (issue.startsWith("cond.")) return "conditions";
  if (/^(action|control|chain|escalate|loop)\.|^rule\.(noAction|tooDeep|crossDomain)/.test(issue)) return "steps";
  return "rule";
}

export type RuleFilter = "all" | "work" | "watch" | "off" | "err" | "never" | "muted" | "det";
// «Правила детекторов» (прототип 153, пункт D9): правила с одним событием одного детектора
export const FILTERS: readonly RuleFilter[] = ["all", "work", "watch", "off", "err", "never", "muted", "det"];
export function passes(r: Rule, filter: RuleFilter, fired: boolean, now: number, broken: boolean): boolean {
  switch (filter) {
    case "all":
      return true;
    case "err":
      return broken;
    case "never":
      return !fired;
    case "muted":
      return isMuted(r, now);
    case "det":
      return isDetRule(r);
    default:
      return modeOf(r) === filter;
  }
}

/** Черновик как правило: его показывают значок, список слева и вкладки. */
export const draftRule = (content: RuleContent, by: string, at: string): Rule => ({
  ...content,
  id: "",
  version: "",
  order: 0,
  mute: null,
  createdAt: at,
  changedAt: at,
  createdBy: by,
  changedBy: by,
});
