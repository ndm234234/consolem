import type { RuleContent, RuleStep, Schedule, DayGroup } from "../../../core/api/gen/contract.schemas";
import { fitsInterval } from "../../../form/rules/interval";
import { addDays, daySpans } from "../schedule/math";
import { catalogProblem, first } from "./catalog";
import { domainProblem } from "./domains";
import { problemsByStep, relaysProblem, stepsProblem } from "./steps";
import { targetProblem, within, type Tools } from "./tools";

const YEAR = 400;
/** Расписание не действует ни минуты больше чем на год вперёд. */
export function isIdle(s: Schedule, groups: readonly DayGroup[], from: Date): boolean {
  if (s.kind === "never") return true;
  const today = addDays(from, 0);
  for (let i = 0; i < YEAR; i++) if (daySpans(s, groups, addDays(today, i)).length) return false;
  return true;
}

const triggerProblem = (x: RuleContent["triggers"][number], tools: Tools): string =>
  targetProblem(tools, tools.words.event({ ...x, match: {} }), x.target, tools.words.eventKinds(x)) ||
  tools.words.fields.problem(x);
/** Что не так с самим запуском: его связка, окно, дни и время. События — отдельно. */
function launchProblem(c: RuleContent, { t, reference }: Tools): string {
  if (c.start === "event") {
    const n = c.triggers.length;
    if (!n) return t("rules.bad.noEvent");
    if (n > 1 && c.whenLogic !== "any" && !c.windowSec) return t("rules.bad.window");
    return n === 1 && c.windowSec ? t("rules.bad.extraWindow") : "";
  }
  if (c.start !== "schedule") return "";
  if (!c.runAt?.days.length || !/^\d\d:\d\d$/.test(c.runAt.time)) return t("rules.bad.runAt");
  // Описание системы не прочитано — о секундах судить не о чем
  const inSeconds = reference?.ruleFeatures?.includes("everySec") ?? !reference;
  if (fitsInterval(c.runAt, inSeconds)) return "";
  return t(inSeconds ? "rules.bad.interval" : "rules.bad.intervalMin");
}
const startProblem = (c: RuleContent, tools: Tools): string =>
  launchProblem(c, tools) || (c.start === "event" ? first(c.triggers, (x) => triggerProblem(x, tools)) : "");
function conditionProblem(x: RuleContent["conditions"][number], tools: Tools): string {
  const { t, word, words } = tools;
  if (x.kind === "mode") return "";
  if (x.kind !== "time")
    return targetProblem(tools, word(`rules.cond.${x.kind}`, x.kind), x.target, words.conditionKinds(x.kind));
  const schedule = tools.schedules.find((s) => s.id === x.scheduleId);
  if (!schedule) return t("rules.bad.schedule");
  return isIdle(schedule, tools.groups, new Date()) ? t("rules.bad.scheduleIdle", { name: schedule.name }) : "";
}
function limitProblem(c: RuleContent, { t }: Tools): string {
  if (!within(c.ratePerMinute, 1, 600)) return t("rules.bad.rate");
  return within(c.validForSec ?? 30, 10, 600) ? "" : t("rules.bad.valid");
}

/** Что не так с каждым пунктом: для схемы хода правила. */
export interface ItemProblems {
  start: string;
  triggers: readonly string[];
  conditions: readonly string[];
  steps: ReadonlyMap<RuleStep, string>;
}
export const itemProblems = (c: RuleContent, self: string | null, tools: Tools): ItemProblems => ({
  start: launchProblem(c, tools),
  triggers: c.triggers.map((x) => triggerProblem(x, tools)),
  conditions: c.conditions.map((x) => conditionProblem(x, tools)),
  steps: problemsByStep(c, self, tools),
});

/** Что мешает правилу работать: первое, в том же порядке, что у сервера. Пусто — ничего. */
export const ruleProblem = (c: RuleContent, self: string | null, tools: Tools): string =>
  relaysProblem(c, tools) ||
  catalogProblem(c, tools) ||
  domainProblem(c, tools) ||
  startProblem(c, tools) ||
  first(c.conditions, (x) => conditionProblem(x, tools)) ||
  stepsProblem(c, self, tools) ||
  limitProblem(c, tools);
