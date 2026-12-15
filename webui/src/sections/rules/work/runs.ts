import type { Reference, RuleStart, Unit } from "../../../core/api/gen/contract.schemas";
import type { System } from "../../../core/kinds/system";

/** Правило с таким запуском может запустить задание: reference.ruleControls[].starts. Нет starts — только сценарий. */
export const runsTasks = (reference: Pick<Reference, "ruleControls"> | undefined, start: RuleStart): boolean =>
  reference?.ruleControls.some((c) => c.control === "runWork" && c.starts?.includes(start)) ?? false;

/** Сценарий задачи: в списке заданий его нет, но правило с ним сервер мог вернуть. */
export const isScenarioUnit = (kinds: System["kinds"], unit: Pick<Unit, "kind"> | undefined): boolean =>
  unit !== undefined && (kinds.get(unit.kind)?.implements?.includes("core.task/1") ?? false);
