import { useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { StepContext } from "../editor/context";
import { StepFields } from "../editor/StepFields";
import { StepKind, type StepOption } from "../editor/StepKind";
import { useDropQuestion } from "../editor/useDropQuestion";
import { isScenario, nestedCount } from "../model";
import { useProblems } from "../ruleIssue";
import { changeTask, isJump, isLoop, isTask, worksUnder } from "../work/flow";
import { ItemFields } from "../work/ItemFields";
import { useTasks } from "../work/tasks";
import { useRuleWords } from "../words";
import { NodeDialog } from "./NodeDialog";

interface Props extends Omit<StepContext, "words"> {
  num: string;
  step: RuleStep;
  /** Шага в правиле ещё нет */
  isNew: boolean;
  options: readonly StepOption[];
  /** Пункт сценария лежит в повторе */
  inLoop: boolean;
  /** Ниже предела веток вложенных пунктов не бывает */
  canNest: boolean;
  /** Правило, каким оно станет с этими шагами на этом месте */
  withSteps: (steps: readonly RuleStep[]) => StepContext["content"];
  onSave: (steps: readonly RuleStep[]) => void;
  onRemove: () => void;
  onClose: () => void;
}
/** Шаг правила или пункт сценария в окне над схемой: те же поля, что в списке. */
export function StepDialog(props: Props) {
  const { num, step: first, isNew, options, inLoop, canNest, withSteps, onSave, onRemove, onClose, ...own } = props;
  const t = useT();
  const [step, setStep] = useState(first);
  // Действие добавило рядом ещё одно: оно встанет следом
  const [after, setAfter] = useState<readonly RuleStep[]>([]);
  const { ask, question } = useDropQuestion();
  const work = isScenario(own.content);
  const tasks = useTasks(work);
  const content = withSteps([step, ...after]);
  // Имена — и у того, что выбрали здесь: в правиле на странице этих объектов ещё нет
  const ctx = { ...own, words: useRuleWords([content]) };
  const problem = useProblems(ctx.words, [content]).items(content, ctx.selfId).steps.get(step);
  const of = work ? "work" : "rule";
  const change = (next: RuleStep, keeps: boolean) => {
    if (work && isTask(step) && isTask(next)) {
      const changed = changeTask(step, next, tasks?.get(next.kind)?.outcomes);
      ask("work.drop", changed.lost, () => setStep(changed.step));
    } else if (keeps) setStep(next);
    else ask(work ? "work.drop" : "dropBranches", work ? worksUnder(step) : nestedCount(step), () => setStep(next));
  };
  return (
    <NodeDialog
      title={t(isNew ? "rules.stepDlg.new" : "rules.stepDlg.edit", { n: num, of })}
      save={t(isNew ? "rules.stepDlg.add" : "rules.stepDlg.save", { of })}
      remove={isNew ? undefined : t("rules.stepDlg.remove", { of })}
      onSave={() => onSave([step, ...after])}
      onRemove={onRemove}
      // Новый повтор ещё пуст: его наполняют потом, на схеме
      problem={isNew && isLoop(step) ? undefined : problem}
      // Вид повтора не меняют: ему хватает высоты своих полей
      size={isLoop(step) ? undefined : "steady"}
      onClose={onClose}
    >
      {!isLoop(step) && (
        <div className="st-dlg-kind">
          <StepKind
            label={t("rules.stepDlg.kind", { of })}
            step={step}
            words={ctx.words}
            options={options}
            onChange={change}
          />
        </div>
      )}
      {work && (isTask(step) || isLoop(step)) ? (
        <ItemFields
          num={num}
          step={step}
          task={isTask(step) ? tasks?.get(step.kind) : undefined}
          inLoop={inLoop}
          canNest={canNest}
          onChange={setStep}
        />
      ) : (
        !isJump(step) && (
          <div className="rl-row st-dlg-f">
            <StepFields
              {...ctx}
              step={step}
              onChange={setStep}
              onAdd={(next) => setAfter([next, ...after])}
              onSwap={(next) => {
                onSave([...next, ...after]);
                onClose();
              }}
            />
          </div>
        )
      )}
      {question}
    </NodeDialog>
  );
}
