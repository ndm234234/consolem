import { useRef, useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import type { StepContext } from "../editor/context";
import { StepFields } from "../editor/StepFields";
import { StepKind, type StepOption } from "../editor/StepKind";
import { useDropQuestion } from "../editor/useDropQuestion";
import { useProblems } from "../ruleIssue";

interface Props extends StepContext {
  num: string;
  step: RuleStep;
  /** Шага в правиле ещё нет */
  isNew: boolean;
  options: readonly StepOption[];
  /** Правило, каким оно станет с этими шагами на этом месте */
  withSteps: (steps: readonly RuleStep[]) => StepContext["content"];
  onSave: (steps: readonly RuleStep[]) => void;
  onRemove: () => void;
  onClose: () => void;
}
/** Шаг правила в окне над схемой: те же поля, что в списке. */
export function StepDialog(props: Props) {
  const { num, step: first, isNew, options, withSteps, onSave, onRemove, onClose, ...ctx } = props;
  const t = useT();
  const [step, setStep] = useState(first);
  // Действие добавило рядом ещё одно: оно встанет следом
  const [after, setAfter] = useState<readonly RuleStep[]>([]);
  const { ask, question } = useDropQuestion();
  const content = withSteps([step, ...after]);
  const problem = useProblems(ctx.words, [content]).items(content, ctx.selfId).steps.get(step);
  // Фокус переходит к шагу на схеме, а не туда, откуда окно открыли
  const done = useRef(false);
  const save = (steps: readonly RuleStep[] = [step, ...after]) => {
    done.current = true;
    onSave(steps);
    onClose();
  };
  return (
    <Dialog
      title={t(isNew ? "rules.stepDlg.new" : "rules.stepDlg.edit", { n: num })}
      className="st-dlg"
      wide
      firm
      onClose={onClose}
      onEnter={() => save()}
      back={() => !done.current}
      foot={
        <>
          {!isNew && (
            <Button
              onClick={() => {
                onClose();
                onRemove();
              }}
            >
              {t("rules.stepDlg.remove")}
            </Button>
          )}
          <span className="tfoot-gap" />
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary onClick={() => save()}>
            {t(isNew ? "rules.stepDlg.add" : "rules.stepDlg.save")}
          </Button>
        </>
      }
    >
      <div className="st-dlg-kind">
        <StepKind
          label={t("rules.stepDlg.kind")}
          step={step}
          words={ctx.words}
          options={options}
          onChange={(next, keeps) => {
            if (keeps) setStep(next);
            else ask("dropBranches", step, () => setStep(next));
          }}
        />
      </div>
      <div className="rl-row st-dlg-f">
        <StepFields
          {...ctx}
          step={step}
          onChange={setStep}
          onAdd={(next) => setAfter([next, ...after])}
          onSwap={(next) => save([...next, ...after])}
        />
      </div>
      <p className="st-dlg-why" role="status">
        {problem && (
          <span className="st-err">
            <Icon name="triangle-alert" /> {problem}
          </span>
        )}
      </p>
      {question}
    </Dialog>
  );
}
