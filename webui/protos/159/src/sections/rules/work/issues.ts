import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { emptyRule } from "../../../core/ruleContent";
import type { RuleFilter } from "../model";
import { useProblems } from "../ruleIssue";
import { useRuleWords } from "../words";
import { flowProblem, stepsOf, useWork, type Item, type Scenario } from "./data";

/** Пункты сценария читают и проверяют как шаги правила с ручным запуском: события у сценария нет. */
export const asRule = (name: string, items: readonly Item[]): RuleContent => ({
  ...emptyRule("manual", name || "—"),
  steps: stepsOf(items),
});
/** Что не так с каждым сценарием; начатые, которые ещё не создали, не считаем. */
export function useWorkIssues(): ReadonlyMap<string, readonly string[]> {
  const { scenarios, parts } = useWork().ready;
  const contents = scenarios.map((s) => asRule(s.name, s.items));
  const problems = useProblems(useRuleWords(contents), contents);
  return new Map(
    scenarios.map((s, i) => [
      s.id,
      [
        flowProblem(s.items, parts),
        ...(contents[i]?.steps.length
          ? problems.of(
              contents[i],
              null,
              s.inputs.map((f) => f.name),
            )
          : []),
      ].filter(Boolean),
    ]),
  );
}
export interface WorkFinding {
  group: "err" | "idle";
  scenario: Scenario;
  what: string;
  todo: string;
}
/** Замечания по сценариям для общей проверки. */
export function useWorkFindings(): WorkFinding[] {
  const { ready, runs } = useWork();
  const issues = useWorkIssues();
  return [
    ...ready.scenarios.flatMap((scenario) =>
      (issues.get(scenario.id) ?? []).map((what): WorkFinding => ({
        group: "err",
        scenario,
        what,
        todo: "Исправить в карточке сценария",
      })),
    ),
    ...ready.scenarios
      .filter((s) => s.enabled && !runs.some((r) => r.scenario === s.id))
      .map((scenario): WorkFinding => ({
        group: "idle",
        scenario,
        what: "Запусков нет",
        todo: "Запустить сценарий или выключить его",
      })),
  ];
}
/** Отбор списка: тот же, что у правил. Приглушить сценарий или оставить «только журнал» нельзя. */
export function workPasses(s: Scenario, filter: RuleFilter, ran: boolean, broken: boolean): boolean {
  switch (filter) {
    case "all":
      return true;
    case "work":
      return s.enabled;
    case "off":
      return !s.enabled;
    case "err":
      return broken;
    case "never":
      return !ran;
    default:
      return false;
  }
}
