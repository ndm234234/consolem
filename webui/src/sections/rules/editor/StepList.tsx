import { Fragment } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { hasBranches, isControl, nestedCount } from "../model";
import { keepMark } from "../moves";
import { yesNo } from "../waits";
import { IconButton } from "../parts";
import { Row } from "../scheme/Row";
import type { StepContext } from "./context";
import { StepFields } from "./StepFields";
import { GroupedSelect } from "./GroupedSelect";
import { InsertSelect } from "./PlusSelect";
import { StepKind } from "./StepKind";
import { useDropQuestion } from "./useDropQuestion";
import { useMoves } from "./useMoves";
import { useNewStep } from "./useNewStep";

interface Props extends StepContext {
  steps: RuleStep[];
  /** Номер шага, в ветке которого этот список: «3Б.» */
  prefix?: string;
  depth?: number;
  onChange: (steps: RuleStep[]) => void;
}
/** Шаги правила или ветки, по порядку. */
export function StepList({ steps, prefix = "", depth = 0, onChange, ...ctx }: Props) {
  const t = useT();
  const { kinds, options, deepest, pick, dialog } = useNewStep(ctx, depth);
  const { said, move, focusOn, taker } = useMoves(steps, prefix, onChange);
  const { ask, question } = useDropQuestion();
  // Пункт выбирают из списка, а не ставят запись наугад, как в старой
  const add = (at: number, id: string) =>
    pick(id, (made) => {
      focusOn(at, "kind");
      onChange(steps.toSpliced(at, 0, made));
    });
  return (
    <>
      <div className="rl-sr" role="status" aria-live="polite">
        {said}
      </div>
      {steps.map((step, i) => {
        const num = `${prefix}${i + 1}`;
        const set = (next: RuleStep) => onChange(steps.with(i, keepMark(step, next)));
        const checks = isControl(step) && step.control === "check" ? [...ctx.checks, step.what] : ctx.checks;
        return (
          <Fragment key={i}>
            <InsertSelect
              label={t("rules.insert.before", { n: num })}
              options={options}
              onChange={(id) => add(i, id)}
            />
            <Row at={`then:${num}`} className="rl-row" role="group" aria-label={t("rules.stepN", { n: num })}>
              <div className="rl-n">{num}</div>
              <div className="rl-f">
                <StepKind
                  label={t("rules.aria.stepKind", { n: num })}
                  step={step}
                  words={ctx.words}
                  options={kinds}
                  ref={taker(i, "kind")}
                  onChange={(next, keeps) => {
                    if (keeps) set(next);
                    else ask("dropBranches", nestedCount(step), () => set(next));
                  }}
                />
              </div>
              <StepFields
                step={step}
                onChange={set}
                onAdd={(next) => onChange(steps.toSpliced(i + 1, 0, next))}
                onSwap={(next) => {
                  focusOn(i + next.length - 1, "kind");
                  onChange(steps.toSpliced(i, 1, ...next));
                }}
                {...ctx}
              />
              <div className="rl-acts">
                <IconButton
                  icon="arrow-up"
                  label={t("rules.stepUp", { n: num })}
                  tip={t("rules.up")}
                  disabled={i === 0}
                  ref={taker(i, "up")}
                  onClick={() => move(i, -1)}
                />
                <IconButton
                  icon="arrow-down"
                  label={t("rules.stepDown", { n: num })}
                  tip={t("rules.down")}
                  disabled={i === steps.length - 1}
                  ref={taker(i, "down")}
                  onClick={() => move(i, 1)}
                />
                <IconButton
                  icon="x"
                  label={t("rules.stepRemove", { n: num, k: nestedCount(step) })}
                  onClick={() => ask("dropStep", nestedCount(step), () => onChange(steps.toSpliced(i, 1)))}
                />
              </div>
            </Row>
            {hasBranches(step) &&
              yesNo(step).map(([b, inner]) => (
                <div className="rl-br" key={b} role="group" aria-label={t(`rules.branch.${step.control}.${b}`)}>
                  <div className="rl-brh">{t(`rules.branch.${step.control}.${b}`)}</div>
                  {!inner.length && <p className="sub rl-nothing">{t("rules.doNothing")}</p>}
                  {depth < deepest && (
                    <StepList
                      {...ctx}
                      checks={checks}
                      steps={inner}
                      prefix={`${num}${t(`rules.branch.letter.${b}`)}.`}
                      depth={depth + 1}
                      onChange={(next) => set({ ...step, [b]: next })}
                    />
                  )}
                </div>
              ))}
          </Fragment>
        );
      })}
      <div className="rl-foot">
        {options[0] && (
          <div className="rl-addev">
            <GroupedSelect
              label={t("rules.then.add")}
              value=""
              first={`${t("rules.then.add")}…`}
              unknown=""
              options={options}
              onChange={(id) => add(steps.length, id)}
            />
          </div>
        )}
      </div>
      {dialog}
      {question}
    </>
  );
}
