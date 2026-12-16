import type { RuleContent, RuleLoop, RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { WAIT_MAX_SEC } from "../../../form/work/launch";
import { isNotChosen, OUTCOMES, ROUNDS_MAX } from "../work/flow";
import { runsTasks } from "../work/runs";
import { lackOf, staleOf, wrongOf } from "../work/tasks";
import { within, type Tools } from "./tools";

/** Что не так с заданием в правиле или в сценарии: те же отказы, что у сервера, но словами о поле. */
export function taskProblem(c: RuleContent, s: RuleRunWork, { t, text, tasks, words, reference }: Tools): string {
  if (c.start !== "work" && !runsTasks(reference, c.start)) return t("rules.bad.taskStart");
  if (isNotChosen(s)) return t("rules.bad.notChosen");
  // Задания ещё не прочитаны: судить не о чем
  if (!tasks) return "";
  const task = tasks.get(s.kind);
  if (!task) return t("rules.bad.taskGone", { name: words.units.get(s.kind)?.name ?? s.kind });
  const { name } = task;
  const stray = OUTCOMES.find((o) => s.on?.[o] && !task.outcomes.includes(o));
  if (stray) return t("rules.bad.taskOutcome", { name, outcome: t(`rules.outcome.${stray}`) });
  if (typeof s.timeoutSec === "number" && !within(s.timeoutSec, 1, WAIT_MAX_SEC))
    return t("rules.bad.taskWait", { name });
  const [stale] = staleOf(task, s.params);
  if (stale !== undefined) return t("rules.bad.taskStale", { name, field: stale });
  const label = ([id, schema]: (typeof task.fields)[number]) => text(schema["x-label"]) || schema.title || id;
  const [lack] = lackOf(task, s.params);
  if (lack) return t("rules.bad.field", { name, field: label(lack) });
  const wrong = wrongOf(task, s.params);
  return wrong ? t("rules.bad.taskValue", { name, field: label(wrong) }) : "";
}
export function loopProblem(s: RuleLoop, { t }: Tools): string {
  if (!s.steps.length) return t("rules.bad.loopEmpty");
  return within(s.maxRounds, 1, ROUNDS_MAX) ? "" : t("rules.issue.loop.rounds");
}
