import type { RuleContent, RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { WAIT_MAX_SEC } from "../../../form/work/launch";
import { isScenarioUnit, runsTasks } from "../work/runs";
import { lackOf, staleOf, wrongOf } from "../work/tasks";
import { within, type Tools } from "./tools";

/** Что не так с заданием в правиле: те же отказы, что у сервера, но словами о поле. */
export function taskProblem(
  c: RuleContent,
  s: RuleRunWork,
  { t, text, tasks, words, kinds, reference }: Tools,
): string {
  if (!runsTasks(reference, c.start)) return t("rules.bad.taskStart");
  // Задания ещё не прочитаны: судить не о чем
  if (!tasks) return "";
  const task = tasks.get(s.kind);
  const unit = words.units.get(s.kind);
  // Вместо задания — сценарий задачи (0.86.0): его поля судит сервер
  if (!task && isScenarioUnit(kinds, unit)) return "";
  if (!task) return t("rules.bad.taskGone", { name: unit?.name ?? s.kind });
  const { name } = task;
  if (typeof s.timeoutSec === "number" && !within(s.timeoutSec, 1, WAIT_MAX_SEC))
    return t("rules.bad.taskWait", { name });
  const [stale] = staleOf(task, s);
  if (stale !== undefined) return t("rules.bad.taskStale", { name, field: stale });
  const label = ([id, schema]: (typeof task.fields)[number]) => text(schema["x-label"]) || schema.title || id;
  const [lack] = lackOf(task, s);
  if (lack) return t("rules.bad.field", { name, field: label(lack) });
  const wrong = wrongOf(task, s.params);
  return wrong ? t("rules.bad.taskValue", { name, field: label(wrong) }) : "";
}
