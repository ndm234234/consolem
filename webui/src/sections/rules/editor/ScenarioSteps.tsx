import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { branchesOf } from "../model";
import type { RuleWords } from "../words";

/** Шаги сценария задачи: только показать. Правку делает экран сценариев (прототип 159). */
export function ScenarioSteps({ steps, words }: { steps: readonly RuleStep[]; words: RuleWords }) {
  return (
    <ol>
      {steps.map((step, i) => (
        <li key={i}>
          {words.step(step)}
          {branchesOf(step).map(([key, list]) => (
            <div key={key} className="rl-br" role="group" aria-label={words.branchName(step, key)}>
              <div className="rl-brh">{words.branchName(step, key)}</div>
              <ScenarioSteps steps={list} words={words} />
            </div>
          ))}
        </li>
      ))}
    </ol>
  );
}
