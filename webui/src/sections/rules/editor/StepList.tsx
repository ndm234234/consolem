import { Fragment, useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Confirm } from "../../../ui/Confirm";
import { DEPTH_MAX, FROM_EVENT, hasBranches, isControl, isUnitStep, nestedCount, sourceFits } from "../model";
import { IconButton } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import type { StepContext } from "./context";
import { StepFields } from "./StepFields";
import { GroupedSelect } from "./GroupedSelect";
import { StepKind, useStepOptions } from "./StepKind";
import { creatable } from "../work/create";
import { NewTaskDialog } from "../work/NewTaskDialog";
import { runsTasks } from "../work/runs";
import { runTask } from "../work/tasks";
import { useMoves } from "./useMoves";

const NEW_TASK = "new:task";

interface Props extends StepContext {
  steps: RuleStep[];
  /** Номер шага, в ветке которого этот список: «3Б.» */
  prefix?: string;
  depth?: number;
  onChange: (steps: RuleStep[]) => void;
}
interface Asking {
  what: "dropBranches" | "dropStep";
  n: number;
  run: () => void;
}
/** Шаги правила или ветки, по порядку. */
export function StepList({ steps, prefix = "", depth = 0, onChange, ...ctx }: Props) {
  const t = useT();
  const reference = useReference();
  const depthMax = reference?.limits.ruleDepth ?? DEPTH_MAX;
  const options = useStepOptions(ctx.content, depth);
  // Нужного задания ещё нет: его создают отсюда же, и оно сразу встаёт в правило
  const system = useSystem();
  const canCreate = runsTasks(reference, ctx.content.start) && creatable(system, "task").length > 0;
  const [creating, setCreating] = useState(false);
  const toAdd = canCreate
    ? options.toSpliced(options.findLastIndex((o) => o.id.startsWith("w:")) + 1 || options.length, 0, {
        id: NEW_TASK,
        label: `${t("work.new.task")}…`,
        group: t("rules.work.tasks"),
        make: () => null,
      })
    : options;
  const { said, move, focusOn, taker } = useMoves(steps, prefix, onChange);
  // Пункт выбирают из списка «Добавить действие…», а не ставят запись наугад, как в старой
  const append = (made: RuleStep) => {
    focusOn(steps.length, "kind");
    onChange([...steps, made]);
  };
  const addStep = (id: string) => {
    if (id === NEW_TASK) {
      setCreating(true);
      return;
    }
    const option = options.find((o) => o.id === id);
    const made = option?.make();
    if (!made) return;
    // Устройство из события — у любого действия, которому оно подходит
    const fromEvent =
      isUnitStep(made) &&
      made.target === null &&
      !!option?.kinds &&
      sourceFits(ctx.content, option.kinds, ctx.words.eventKinds);
    append(fromEvent ? { ...made, target: FROM_EVENT } : made);
  };
  // Шаг с ветками убирают или меняют с вопросом: вместе с ним пропадёт вложенное
  const [asking, setAsking] = useState<Asking | null>(null);
  const withQuestion = (what: Asking["what"], step: RuleStep, run: () => void) => {
    const n = nestedCount(step);
    if (n) setAsking({ what, n, run });
    else run();
  };
  return (
    <>
      <div className="rl-sr" role="status" aria-live="polite">
        {said}
      </div>
      {steps.map((step, i) => {
        const num = `${prefix}${i + 1}`;
        const set = (next: RuleStep) => onChange(steps.with(i, next));
        const checks = isControl(step) && step.control === "check" ? [...ctx.checks, step.what] : ctx.checks;
        return (
          <Fragment key={i}>
            <Row at={`then:${num}`} className="rl-row" role="group" aria-label={t("rules.stepN", { n: num })}>
              <div className="rl-n">{num}</div>
              <div className="rl-f">
                <StepKind
                  label={t("rules.aria.stepKind", { n: num })}
                  step={step}
                  words={ctx.words}
                  options={options}
                  ref={taker(i, "kind")}
                  onChange={(next, keeps) => {
                    if (keeps) set(next);
                    else withQuestion("dropBranches", step, () => set(next));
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
                  onClick={() => withQuestion("dropStep", step, () => onChange(steps.toSpliced(i, 1)))}
                />
              </div>
            </Row>
            {hasBranches(step) &&
              (["yes", "no"] as const).map((b) => (
                <div className="rl-br" key={b} role="group" aria-label={t(`rules.branch.${step.control}.${b}`)}>
                  <div className="rl-brh">{t(`rules.branch.${step.control}.${b}`)}</div>
                  {!step[b].length && <p className="sub rl-nothing">{t("rules.doNothing")}</p>}
                  {depth < depthMax && (
                    <StepList
                      {...ctx}
                      checks={checks}
                      steps={step[b]}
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
        {toAdd[0] && (
          <div className="rl-addev">
            <GroupedSelect
              label={t("rules.then.add")}
              value=""
              first={`${t("rules.then.add")}…`}
              unknown=""
              options={toAdd}
              onChange={addStep}
            />
          </div>
        )}
      </div>
      {creating && <NewTaskDialog onCreated={(task) => append(runTask(task))} onClose={() => setCreating(false)} />}
      {asking && (
        <Confirm
          title={t(`rules.${asking.what}`)}
          action={t("rules.remove")}
          cancel={t("common.cancel")}
          onConfirm={asking.run}
          onClose={() => setAsking(null)}
        >
          <p>{t(`rules.${asking.what}.text`, { n: asking.n })}</p>
          <p className="sub">{t("rules.canReset")}</p>
        </Confirm>
      )}
    </>
  );
}
