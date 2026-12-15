import type { RuleLoop, RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { WAIT_MAX_SEC } from "../../../form/work/launch";
import { isNotChosen, OUTCOMES, ROUNDS_MAX } from "../work/flow";
import { lackOf, staleOf, wrongOf } from "../work/tasks";
import { within, type Tools } from "./tools";

/** Что не так с заданием сценария: те же отказы, что у сервера, но словами о поле. */
export function taskProblem(s: RuleRunWork, { t, text, tasks, words, kinds }: Tools): string {
  if (isNotChosen(s)) return t("rules.bad.notChosen");
  // Задания ещё не прочитаны: судить не о чем
  if (!tasks) return "";
  const task = tasks.get(s.kind);
  const unit = words.units.get(s.kind);
  // Вместо задания — другой сценарий (0.86.0): его поля и вложенность судит сервер
  if (!task && unit && kinds.get(unit.kind)?.implements?.includes("core.task/1")) return "";
  if (!task) return t("rules.bad.taskGone", { name: unit?.name ?? s.kind });
  const { name } = task;
  const stray = OUTCOMES.find((o) => s.on?.[o] && !task.outcomes.includes(o));
  if (stray) return t("rules.bad.taskOutcome", { name, outcome: t(`rules.outcome.${stray}`) });
  if (typeof s.timeoutSec === "number" && !within(s.timeoutSec, 1, WAIT_MAX_SEC))
    return t("rules.bad.taskWait", { name });
  const [stale] = staleOf(task, s.params);
  if (stale !== undefined) return t("rules.bad.taskStale", { name, field: stale });
  const label = ([id, schema]: (typeof task.fields)[number]) => text(schema["x-label"]) || schema.title || id;
  const [lack] = lackOf(task, s.params, s.paramsFrom);
  if (lack) return t("rules.bad.field", { name, field: label(lack) });
  const wrong = wrongOf(task, s.params);
  return wrong ? t("rules.bad.taskValue", { name, field: label(wrong) }) : "";
}
export function loopProblem(s: RuleLoop, { t }: Tools): string {
  if (!s.steps.length) return t("rules.bad.loopEmpty");
  return within(s.maxRounds, 1, ROUNDS_MAX) ? "" : t("rules.issue.loop.rounds");
}
