import { Fragment, useState, type ReactNode } from "react";
import { Row } from "../scheme/Row";
import type { RuleLoop, RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { minutes, WAIT_MAX_SEC } from "../../../form/work/launch";
import { Icon } from "../../../ui/Icon";
import { formatAiModelLabel, useAiAccounts } from "../agt/api";
import type { AiAccount } from "../agt/types";
import type { StepContext } from "../editor/context";
import { GroupedSelect } from "../editor/GroupedSelect";
import { StepFields } from "../editor/StepFields";
import { keepTarget, optionId, useStepOptions, type StepOption, taskOptions } from "../editor/StepKind";
import { useMoves } from "../editor/useMoves";
import { DEPTH_MAX, hasBranches, isControl } from "../model";
import { IconButton, NumberInput } from "../parts";
import { useReference } from "../queries";
import { CallFields } from "./CallFields";
import {
  appendPureReturnStep,
  appendResumeStep,
  asExtendedRunWork,
  asParallel,
  asReturnStep,
  asRuleStep,
  canRepeat,
  changeTask,
  collectReturnTargets,
  collectRunWorkIndex,
  externalResumeTarget,
  externalReturnTarget,
  findReturnTargetById,
  findStepById,
  intoLoop,
  isEndless,
  isJump,
  isLoop,
  isNotChosen,
  isParallel,
  isReturnStep,
  isTask,
  loopBeside,
  makePureReturnStep,
  makeResumeStep,
  newLoop,
  newParallel,
  NOT_CHOSEN,
  OUTCOMES,
  outOfLoop,
  priorReturnTargetsAt,
  priorStepsAt,
  replaceStepWithPureReturn,
  replaceStepWithResume,
  RETURN_START_OPTION_ID,
  RETURN_START_TARGET,
  ROUNDS_MAX,
  withOutcome,
  worksIn,
  worksUnder,
  type BranchLetterFn,
  type IndexedReturnTarget,
  type IndexedRunWork,
  type PriorStepOption,
  type ReturnTargetOption,
} from "./flow";
import { isAiModelParam } from "./ParamFields";
import { usePage } from "../view";
import { creatable } from "./create";
import { NewTaskDialog } from "./NewTaskDialog";
import { runTask, type Tasks } from "./tasks";

interface Context extends StepContext {
  /** null — ещё не прочитаны */
  tasks: Tasks | null;
  depth?: number;
  inLoop?: boolean;
  inParallel?: boolean;
  /** Корневой список шагов сценария для атомарной материализации stepId и расчёта priorSteps */
  rootSteps?: readonly RuleStep[];
  onRootChange?: (steps: RuleStep[]) => void;
  runWorkIndex?: readonly IndexedRunWork[];
  returnTargetIndex?: readonly IndexedReturnTarget[];
  aiAccounts?: readonly AiAccount[];
}
interface ListProps extends Context {
  steps: readonly RuleStep[];
  prefix?: string;
  onChange: (steps: RuleStep[]) => void;
  /** Вынести пункт из повтора: есть только у списка самого повтора */
  onOut?: (i: number) => void;
}
/** Задания ещё нет: завести его, не уходя со сценария */
const NEW_TASK = "new";
const JUMPS = ["continue", "break"] as const;
const useDeepest = () => useReference()?.limits.ruleDepth ?? DEPTH_MAX;

/** Правка уберёт вложенные пункты: сначала вопрос. */
function useDropQuestion() {
  const t = useT();
  const [asking, setAsking] = useState<{ n: number; run: () => void } | null>(null);
  const ask = (n: number, run: () => void) => {
    if (n > 0) setAsking({ n, run });
    else run();
  };
  const question = asking && (
    <Confirm
      title={t("rules.work.drop")}
      action={t("rules.remove")}
      cancel={t("common.cancel")}
      onConfirm={asking.run}
      onClose={() => setAsking(null)}
    >
      <p>{t("rules.work.drop.text", { n: asking.n })}</p>
      <p className="sub">{t("rules.canReset")}</p>
    </Confirm>
  );
  return { ask, question };
}

/** Один список, как у правил: задания, действия, ход выполнения. Задания — первыми. */
function useItemOptions({ content, tasks, depth = 0, inLoop = false, inParallel = false }: Context): StepOption[] {
  const t = useT();
  const deepest = useDeepest();
  const { control } = useSystem();
  // Следующий пункт и так ждёт конца прежнего. Чем кончится сценарий после «Прервать», контракт ещё не сказал
  const own = useStepOptions(content, depth).filter((o) => o.id !== "c:after" && o.id !== "c:abort");
  if (inParallel) {
    // Внутри parallel держим только параллельные задания runWork (без вложенных parallel и loop)
    return control("runWork") ? taskOptions(tasks?.values() ?? [], t("rules.work.tasks")) : [];
  }
  const flow = t("rules.ctl");
  const jumps = JUMPS.filter(control).map((jump): StepOption => ({
    id: `c:${jump}`,
    label: t(`rules.ctl.${jump}`),
    group: flow,
    make: () => ({ control: jump }),
  }));
  const loop: StepOption = {
    id: "c:loop",
    label: t("rules.work.loop"),
    group: flow,
    alias: t("rules.work.loopFind"),
    make: () => newLoop(),
  };
  const parallel: StepOption = {
    id: "c:parallel",
    label: t("rules.work.parallel"),
    group: flow,
    alias: t("rules.work.parallelFind"),
    make: () => asRuleStep(newParallel()),
  };
  return [
    ...(control("runWork") ? taskOptions(tasks?.values() ?? [], t("rules.work.tasks")) : []),
    ...own.map((o): StepOption => ({ ...o, make: () => withoutEvent(o.make(), t("rules.work.ask")) })),
    // Повтора внутри повтора не бывает: запуск называет один раунд
    ...(control("loop") && !inLoop && depth < deepest ? [loop] : []),
    ...(control("parallel") && depth < deepest ? [parallel] : []),
    ...(inLoop ? jumps : []),
  ];
}
/** События у сценария нет: «устройство из события» и «{камера}» в вопросе ему не подходят */
function withoutEvent(s: RuleStep | null, text: string): RuleStep | null {
  if (!s || !isControl(s)) return s;
  return s.control === "check" ? { ...s, target: null } : s.control === "ask" ? { ...s, text } : s;
}

/** Задания и действия по порядку: строка на каждое, под ней — только те исходы, которые настроили. */
export function FlowList({ steps, prefix = "", onChange, onOut, ...ctx }: ListProps) {
  const { tasks, words, depth = 0, inLoop = false, inParallel = false } = ctx;
  const t = useT();
  const { open } = usePage();
  const deepest = useDeepest();
  const rootSteps = ctx.rootSteps ?? steps;
  const onRootChange = ctx.onRootChange ?? onChange;
  const { accounts: fetchedAiAccounts } = useAiAccounts(ctx.aiAccounts === undefined);
  const aiAccounts = ctx.aiAccounts ?? fetchedAiAccounts;
  const branchLetter: BranchLetterFn = (b) =>
    b === "onMaxReturns" ? t("agt.work.returnLimitLetter") : t(`rules.branch.letter.${b}`);
  const taskNameOf = (s: RuleRunWork) => tasks?.get(s.kind)?.name ?? words.units.get(s.kind)?.name ?? s.kind;
  const loopLabelOf = (loop: RuleLoop) => t("agt.work.returnLoopLabel", { n: loop.maxRounds });
  const startLabel = t("agt.work.returnStartLabel");
  const computedIndex = ctx.runWorkIndex ?? collectRunWorkIndex(rootSteps, taskNameOf, branchLetter);
  const computedReturnIndex =
    ctx.returnTargetIndex ?? collectReturnTargets(rootSteps, taskNameOf, loopLabelOf, branchLetter);
  const sharedCtx: Context = {
    ...ctx,
    rootSteps,
    onRootChange,
    runWorkIndex: computedIndex,
    returnTargetIndex: computedReturnIndex,
    aiAccounts,
  };
  const options = useItemOptions(sharedCtx);
  const [creating, setCreating] = useState(false);
  const system = useSystem();
  const canCreate = system.control("runWork") && creatable(system, "task").length > 0;
  const resumeOptionsOf = (priors: readonly PriorStepOption[]): StepOption[] => {
    if (!priors.length || !system.control("runWork")) return [];
    const group = t("agt.work.resumeGroup");
    return priors.map((p): StepOption => ({
      id: `r:${p.stepId}`,
      label: `↩ ${t("agt.work.resumeOption", { target: p.label })}`,
      group,
      make: () => makeResumeStep(p),
    }));
  };
  const returnOptionsOf = (targets: readonly ReturnTargetOption[]): StepOption[] => {
    if (!targets.length || !system.control("runWork")) return [];
    const group = t("agt.work.returnGroup");
    return targets.map((target): StepOption => {
      if (target.isStart) {
        return {
          id: RETURN_START_OPTION_ID,
          label: t("agt.work.returnStartOption"),
          group,
          make: () => makePureReturnStep(RETURN_START_TARGET),
        };
      }
      return {
        id: `g:${target.targetStep}`,
        label: t("agt.work.returnOption", { label: target.label }),
        group,
        make: () => makePureReturnStep(target.targetStep),
      };
    });
  };
  const withLinkGroups = (
    base: readonly StepOption[],
    resumePriors: readonly PriorStepOption[],
    returnTargets: readonly ReturnTargetOption[],
  ): StepOption[] => {
    const linkOpts = [...resumeOptionsOf(resumePriors), ...returnOptionsOf(returnTargets)];
    if (!linkOpts.length) return [...base];
    const afterTasks = base.findLastIndex((o) => o.id.startsWith("w:") || o.id === NEW_TASK) + 1;
    return base.toSpliced(afterTasks, 0, ...linkOpts);
  };
  const tasksEnd = options.findLastIndex((o) => o.id.startsWith("w:")) + 1;
  const baseToAdd = canCreate
    ? options.toSpliced(tasksEnd, 0, {
        id: NEW_TASK,
        label: `${t("work.new.task")}…`,
        group: t("rules.work.tasks"),
        make: () => null,
      })
    : options;
  const addPriorSteps = priorStepsAt(rootSteps, computedIndex, prefix, steps.length, branchLetter);
  const addReturnTargets = priorReturnTargetsAt(
    rootSteps,
    computedReturnIndex,
    prefix,
    steps.length,
    branchLetter,
    startLabel,
  );
  const toAdd = withLinkGroups(baseToAdd, addPriorSteps, addReturnTargets);
  const { said, say, move, focusOn, taker } = useMoves(steps, prefix, onChange);
  const { question, ask } = useDropQuestion();
  // Исходы открыли: пока в них ничего не выбрали, это не правка
  const [opened, setOpened] = useState<readonly RuleStep[]>([]);
  // Правка пункта даёт новый объект: строки исходов открыты и у него, и после перестановки
  const put = (i: number, next: RuleStep) => {
    const step = steps[i];
    setOpened((was) => was.map((x) => (x === step ? next : x)));
    onChange(steps.with(i, next));
  };
  const append = (made: RuleStep) => {
    focusOn(steps.length, "kind");
    onChange([...steps, made]);
  };
  const add = (id: string) => {
    if (id === NEW_TASK) {
      setCreating(true);
      return;
    }
    if (id.startsWith("r:")) {
      const targetStepId = id.slice(2);
      const chosen = addPriorSteps.find((p) => p.stepId === targetStepId);
      if (chosen) {
        const { steps: nextRoot } = appendResumeStep(rootSteps, prefix, chosen, branchLetter);
        focusOn(steps.length, "kind");
        onRootChange(nextRoot);
      }
      return;
    }
    if (id.startsWith("g:")) {
      const targetStepId = id === RETURN_START_OPTION_ID ? RETURN_START_TARGET : id.slice(2);
      const chosen = addReturnTargets.find((p) => p.targetStep === targetStepId);
      if (chosen) {
        const { steps: nextRoot } = appendPureReturnStep(rootSteps, prefix, chosen, branchLetter);
        focusOn(steps.length, "kind");
        onRootChange(nextRoot);
      }
      return;
    }
    const made = options.find((o) => o.id === id)?.make();
    if (made) append(made);
  };
  const replace = (
    i: number,
    step: RuleStep,
    id: string,
    rowPriorSteps: readonly PriorStepOption[],
    rowReturnTargets: readonly ReturnTargetOption[],
  ) => {
    if (id.startsWith("r:")) {
      const targetStepId = id.slice(2);
      const chosen = rowPriorSteps.find((p) => p.stepId === targetStepId);
      if (!chosen) return;
      const made = makeResumeStep(chosen, step);
      const applyReplace = (nextStep: RuleRunWork) => {
        setOpened((was) => was.map((x) => (x === step ? nextStep : x)));
        onRootChange(replaceStepWithResume(rootSteps, step, chosen, nextStep));
      };
      if (isTask(step)) {
        const changed = changeTask(step, made, tasks?.get(made.kind)?.outcomes ?? OUTCOMES);
        ask(changed.lost, () => applyReplace(changed.step));
      } else {
        ask(worksUnder(step), () => applyReplace(made));
      }
      return;
    }
    if (id.startsWith("g:")) {
      const targetStepId = id === RETURN_START_OPTION_ID ? RETURN_START_TARGET : id.slice(2);
      const chosen = rowReturnTargets.find((p) => p.targetStep === targetStepId);
      if (!chosen) return;
      const made = makePureReturnStep(chosen.targetStep, step);
      const applyReplace = () => {
        setOpened((was) => was.filter((x) => x !== step));
        onRootChange(replaceStepWithPureReturn(rootSteps, step, chosen, made));
      };
      if (isReturnStep(step)) {
        applyReplace();
      } else if (isTask(step) && externalReturnTarget(step)) {
        const lostOutcomes = worksIn(OUTCOMES.flatMap((o) => step.on?.[o] ?? []));
        ask(lostOutcomes, applyReplace);
      } else {
        ask(worksUnder(step), applyReplace);
      }
      return;
    }
    const option = options.find((o) => o.id === id);
    const made = option?.make();
    if (!made) return;
    const next = keepTarget(made, step, words, option?.kinds);
    if (isTask(step) && isTask(next)) {
      const changed = changeTask(step, next, tasks?.get(next.kind)?.outcomes ?? OUTCOMES);
      ask(changed.lost, () => put(i, changed.step));
    } else if (hasBranches(step) && hasBranches(next)) put(i, { ...next, yes: step.yes, no: step.no });
    else ask(worksUnder(step), () => put(i, next));
  };
  return (
    <>
      <div className="rl-sr" role="status" aria-live="polite">
        {said}
      </div>
      {steps.map((step, i) => {
        const num = `${prefix}${i + 1}`;
        const set = (next: RuleStep) => put(i, next);
        const task = isTask(step) ? tasks?.get(step.kind) : undefined;
        const parallel = asParallel(step);
        const pureReturn = asReturnStep(step);
        const extTask = isTask(step) ? asExtendedRunWork(step) : undefined;
        const rowPriorSteps = priorStepsAt(rootSteps, computedIndex, prefix, i, branchLetter);
        const rowReturnTargets = priorReturnTargetsAt(
          rootSteps,
          computedReturnIndex,
          prefix,
          i,
          branchLetter,
          startLabel,
        );
        const rowOptions = withLinkGroups(options, rowPriorSteps, rowReturnTargets);
        const pureReturnLabel = pureReturn
          ? pureReturn.targetStep === RETURN_START_TARGET
            ? t("agt.work.returnStartOption")
            : t("agt.work.returnOption", {
                label: findReturnTargetById(computedReturnIndex, pureReturn.targetStep)?.label ?? pureReturn.targetStep,
              })
          : undefined;
        const externalReturn = isTask(step) ? externalReturnTarget(step) : undefined;
        const externalResume = !externalReturn && isTask(step) ? externalResumeTarget(step) : undefined;
        const returnTargetLabel = externalReturn
          ? (findReturnTargetById(computedReturnIndex, externalReturn)?.label ??
            findStepById(computedIndex, externalReturn)?.label ??
            externalReturn)
          : undefined;
        const resumedTarget = externalResume
          ? (findStepById(computedIndex, externalResume)?.label ?? externalResume)
          : undefined;
        const aiModelParamName = task?.fields.find(([name, schema]) => isAiModelParam(name, schema))?.[0] ?? "ai_model";
        const rawParamModel = isTask(step) ? step.params?.[aiModelParamName] : undefined;
        const paramAiModel =
          typeof rawParamModel === "string" && rawParamModel.trim() ? rawParamModel.trim() : undefined;
        const stepAiModel = paramAiModel ?? extTask?.aiModel;
        const id = optionId(step);
        const hasOn = isTask(step) && Object.keys(step.on ?? {}).length > 0;
        const outcomes = isTask(step) && (opened.includes(step) || hasOn);
        return (
          <Fragment key={i}>
            <Row at={`then:${num}`} className="rl-row" role="group" aria-label={t("rules.work.item", { n: num })}>
              <div className="rl-n">{num}</div>
              {isLoop(step) ? (
                <div className="wk-loop">
                  <Icon name="refresh-cw" /> {t("rules.work.roundsBefore")}{" "}
                  <NumberInput
                    label={t("rules.work.rounds")}
                    min={1}
                    max={ROUNDS_MAX}
                    value={step.maxRounds}
                    onChange={(maxRounds) => set({ ...step, maxRounds })}
                  />{" "}
                  {t("rules.work.roundsAfter", { n: step.maxRounds })}
                </div>
              ) : parallel ? (
                <div className="wk-loop agt-parallel-head">
                  <Icon name="network" />
                  <span>{t("rules.ctl.parallel")}</span>
                  <span className="wk-badge">{t("agt.work.parallelBranches", { n: parallel.steps.length })}</span>
                </div>
              ) : (
                <div className="rl-f wk-kind">
                  <GroupedSelect
                    ref={taker(i, "kind")}
                    label={t("rules.work.kind", { n: num })}
                    value={id}
                    unknown={
                      pureReturnLabel
                        ? pureReturnLabel
                        : externalReturn
                          ? t("agt.work.returnOption", { label: returnTargetLabel ?? externalReturn })
                          : externalResume
                            ? `↩ ${t("agt.work.resumeOption", { target: resumedTarget ?? externalResume })}`
                            : isControl(step)
                              ? words.step(step)
                              : t("rules.absent", { name: words.actionHead(step) })
                    }
                    options={rowOptions}
                    onChange={(next) => replace(i, step, next, rowPriorSteps, rowReturnTargets)}
                  />
                  {isTask(step) && step.kind && (
                    // Ссылка, а не кнопка: работает и там, где править нельзя
                    <a
                      className="btn s btn-icon"
                      href={`#task=${step.kind}`}
                      aria-label={t("rules.work.openTask")}
                      title={t("rules.work.openTask")}
                      onClick={(e) => {
                        e.preventDefault();
                        open({ type: "task", id: step.kind });
                      }}
                    >
                      <Icon name="external-link" />
                    </a>
                  )}
                </div>
              )}
              {!extTask?.resumeFromStep && !extTask?.returnToStep && stepAiModel && (
                <span
                  className="wk-badge agt-step-badge agt-step-badge-model"
                  title={`${t("agt.work.aiModel")}: ${formatAiModelLabel(stepAiModel, aiAccounts)}`}
                >
                  {formatAiModelLabel(stepAiModel, aiAccounts)}
                </span>
              )}
              {isTask(step) && task && <CallFields key={id} step={step} task={task} onChange={set} />}
              {!isTask(step) && !isLoop(step) && !isParallel(step) && !isJump(step) && !isReturnStep(step) && (
                <StepFields
                  {...sharedCtx}
                  step={step}
                  onChange={set}
                  onAdd={(next) => onChange(steps.toSpliced(i + 1, 0, next))}
                  onSwap={(next) => {
                    focusOn(i + next.length - 1, "kind");
                    onChange(steps.toSpliced(i, 1, ...next));
                  }}
                />
              )}
              <span className="wk-gap" />
              {isTask(step) && !outcomes && (
                <button type="button" className="lk lk-act" onClick={() => setOpened([...opened, step])}>
                  {t("rules.work.outcomes")}
                </button>
              )}
              {isTask(step) && outcomes && !hasOn && (
                <button
                  type="button"
                  className="lk lk-act"
                  onClick={() => setOpened((was) => was.filter((x) => x !== step))}
                >
                  {t("agt.work.hideOutcomes")}
                </button>
              )}
              {isTask(step) && outcomes && hasOn && (
                <button
                  type="button"
                  className="lk lk-act"
                  onClick={() =>
                    ask(worksIn(OUTCOMES.flatMap((o) => step.on?.[o] ?? [])), () => {
                      const cleared: RuleRunWork = { ...step };
                      delete cleared.on;
                      delete cleared.timeoutSec;
                      setOpened((was) => was.filter((x) => x !== step));
                      onChange(steps.with(i, cleared));
                    })
                  }
                >
                  {t("agt.work.resetOutcomes")}
                </button>
              )}
              {system.control("loop") && !inLoop && !inParallel && canRepeat(step, depth, deepest) && (
                <button
                  type="button"
                  className="lk lk-act"
                  aria-label={t("rules.work.intoN", { n: num })}
                  title={t(`rules.work.into.${loopBeside(steps, i)}`)}
                  onClick={() => {
                    say(t("rules.work.intoSaid", { n: num }));
                    onChange(intoLoop(steps, i));
                  }}
                >
                  {t("rules.work.into")}
                </button>
              )}
              {onOut && !isJump(step) && (
                <button
                  type="button"
                  className="lk lk-act"
                  aria-label={t("rules.work.outN", { n: num })}
                  title={t("rules.work.outTip")}
                  onClick={() => onOut(i)}
                >
                  {t("rules.work.out")}
                </button>
              )}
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
                  label={t("rules.stepRemove", { n: num, k: 0 })}
                  onClick={() => ask(worksUnder(step), () => onChange(steps.toSpliced(i, 1)))}
                />
              </div>
            </Row>
            <Inner
              key={id}
              {...sharedCtx}
              step={step}
              num={num}
              outcomes={outcomes}
              onChange={(next) => {
                // Последнюю ветку сняли — строки исходов остаются на месте
                set(next);
                if (isTask(next) && outcomes) setOpened((was) => [...was, next]);
              }}
              // С последним пунктом уходит и повтор, а с ним — ветка «раунды кончились»
              onOut={(k) =>
                ask(isLoop(step) && step.steps.length === 1 ? worksIn(step.onExhausted ?? []) : 0, () => {
                  say(t("rules.work.outSaid", { n: `${num}.${k + 1}` }));
                  onChange(outOfLoop(steps, i, k));
                })
              }
            />
          </Fragment>
        );
      })}
      <div className="rl-foot">
        <div className="rl-addev">
          <GroupedSelect
            label={t("rules.work.add")}
            value=""
            first={`${t("rules.work.add")}…`}
            unknown=""
            options={toAdd}
            onChange={add}
          />
        </div>
      </div>
      {question}
      {creating && <NewTaskDialog onCreated={(task) => append(runTask(task))} onClose={() => setCreating(false)} />}
    </>
  );
}

interface InnerProps extends Context {
  step: RuleStep;
  num: string;
  /** Исходы задания открыты */
  outcomes: boolean;
  onChange: (step: RuleStep) => void;
  onOut: (i: number) => void;
}
/** Что вложено в пункт: исходы задания, раунды повтора, параллельный блок, «да» и «нет». */
function Inner({ step, num, outcomes, onChange, onOut, ...ctx }: InnerProps) {
  const t = useT();
  const { depth = 0, checks } = ctx;
  const pureReturn = asReturnStep(step);
  if (pureReturn) {
    const { onMaxReturns, ...rest } = pureReturn;
    const maxReturns = pureReturn.maxReturns ?? 3;
    return (
      <div className="wk-outs">
        <Exit
          {...ctx}
          inLoop={false}
          badge={
            <span className="wk-badge agt-return-limit-badge">
              <span>{t("agt.work.maxReturnsPrefix")}</span>
              <NumberInput
                label={t("agt.work.maxReturnsLabel")}
                min={1}
                max={ROUNDS_MAX}
                value={maxReturns}
                onChange={(nextMax) => onChange(asRuleStep({ ...pureReturn, maxReturns: nextMax }))}
              />
              <span>{t("agt.work.maxReturnsSuffix")}</span>
            </span>
          }
          label={t("agt.work.maxReturnsBranchN", { n: num, count: maxReturns })}
          absent="fail"
          steps={onMaxReturns}
          prefix={`${num}${t("agt.work.returnLimitLetter")}.`}
          onChange={(list) => onChange(asRuleStep(list ? { ...rest, onMaxReturns: list } : rest))}
        />
      </div>
    );
  }
  if (isTask(step)) {
    const isReturn = Boolean(externalReturnTarget(step));
    if (!outcomes && !isReturn) return null;
    const ext = asExtendedRunWork(step);
    const { onMaxReturns, ...rest } = ext;
    const maxReturns = ext.maxReturns ?? 3;
    return (
      <>
        {outcomes && <Outcomes {...ctx} step={step} num={num} onChange={onChange} />}
        {isReturn && (
          <div className="wk-outs">
            <Exit
              {...ctx}
              inLoop={false}
              badge={
                <span className="wk-badge agt-return-limit-badge">
                  <span>{t("agt.work.maxReturnsPrefix")}</span>
                  <NumberInput
                    label={t("agt.work.maxReturnsLabel")}
                    min={1}
                    max={ROUNDS_MAX}
                    value={maxReturns}
                    onChange={(nextMax) => onChange({ ...ext, maxReturns: nextMax })}
                  />
                  <span>{t("agt.work.maxReturnsSuffix")}</span>
                </span>
              }
              label={t("agt.work.maxReturnsBranchN", { n: num, count: maxReturns })}
              absent="fail"
              steps={onMaxReturns}
              prefix={`${num}${t("agt.work.returnLimitLetter")}.`}
              onChange={(list) => onChange(list ? { ...rest, onMaxReturns: list } : rest)}
            />
          </div>
        )}
      </>
    );
  }
  const parallel = asParallel(step);
  if (parallel) {
    return (
      <div className="rl-br wk-body" role="group" aria-label={t("rules.branch.parallel.steps")}>
        <div className="rl-brh">{t("rules.branch.parallel.steps")}</div>
        <FlowList
          {...ctx}
          steps={parallel.steps}
          prefix={`${num}.`}
          depth={depth + 1}
          inParallel
          onChange={(list) => onChange(asRuleStep({ control: "parallel", steps: list }))}
        />
      </div>
    );
  }
  if (isLoop(step)) {
    const { onExhausted, ...loop } = step;
    return (
      <>
        <div className="rl-br wk-body" role="group" aria-label={t("rules.branch.loop.steps")}>
          <div className="rl-brh">{t("rules.branch.loop.steps")}</div>
          <FlowList
            {...ctx}
            steps={step.steps}
            prefix={`${num}.`}
            depth={depth + 1}
            inLoop
            onChange={(steps) => onChange({ ...step, steps })}
            onOut={onOut}
          />
        </div>
        <div className="wk-outs">
          {isEndless(step) && (
            <div className="nt bk-warn" role="note">
              <Icon name="triangle-alert" /> {t("rules.work.endless")} {t("rules.work.endlessFix")}
            </div>
          )}
          <Exit
            {...ctx}
            // После раундов повтора уже нет
            inLoop={false}
            badge={<span className="wk-badge">{t("rules.work.exhausted")}</span>}
            label={t("rules.work.exhaustedN", { n: num })}
            absent="fail"
            steps={onExhausted}
            prefix={`${num}${t("rules.branch.letter.onExhausted")}.`}
            onChange={(list) => onChange(list ? { ...loop, onExhausted: list } : loop)}
          />
        </div>
      </>
    );
  }
  if (!hasBranches(step)) return null;
  const above = step.control === "check" ? [...checks, step.what] : checks;
  return (["yes", "no"] as const).map((b) => {
    const title = t(`rules.branch.${step.control}.${b}`);
    return (
      <div className="rl-br" key={b} role="group" aria-label={title}>
        <div className="rl-brh">{title}</div>
        {!step[b].length && <p className="sub rl-nothing">{t("rules.work.go")}</p>}
        <FlowList
          {...ctx}
          checks={above}
          steps={step[b]}
          prefix={`${num}${t(`rules.branch.letter.${b}`)}.`}
          depth={depth + 1}
          onChange={(list) => onChange({ ...step, [b]: list })}
        />
      </div>
    );
  });
}

type OutcomesProps = Context & { step: RuleRunWork; num: string; onChange: (step: RuleRunWork) => void };
/** Строка на исход: что делать. */
function Outcomes({ step, num, onChange, ...ctx }: OutcomesProps) {
  const t = useT();
  const taskDef = ctx.tasks?.get(step.kind);
  const declared = taskDef?.outcomes ?? OUTCOMES;
  const taskTimeoutSec = taskDef?.timeoutSec ?? null;
  // Исход, которого у задания больше нет, виден, пока его ветку не убрали
  return (
    <div className="wk-outs">
      {OUTCOMES.filter((o) => declared.includes(o) || step.on?.[o]).map((o) => {
        const isStagnationActive = o === "stagnation" && step.on?.stagnation !== undefined;
        const badge = isStagnationActive ? (
          <span className="wk-badge stagnation agt-return-limit-badge">
            {t("rules.outcome.stagnation")}{" "}
            <input
              type="number"
              min={1}
              max={Math.floor(WAIT_MAX_SEC / 60)}
              step={1}
              aria-label={t("agt.work.stagnationTimeoutStep")}
              title={
                taskTimeoutSec !== null && taskTimeoutSec > 0
                  ? t("agt.work.stagnationFromTask", { n: minutes(taskTimeoutSec) })
                  : t("agt.work.timeoutInfinite")
              }
              value={typeof step.timeoutSec === "number" && step.timeoutSec > 0 ? String(minutes(step.timeoutSec)) : ""}
              placeholder={taskTimeoutSec !== null && taskTimeoutSec > 0 ? String(minutes(taskTimeoutSec)) : "∞"}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const rest: RuleRunWork = { ...step };
                delete rest.timeoutSec;
                if (!raw) {
                  onChange(rest);
                  return;
                }
                const n = Number(raw);
                if (Number.isFinite(n) && n > 0) {
                  const sec = Math.min(WAIT_MAX_SEC, Math.max(1, Math.round(n * 60)));
                  onChange({ ...rest, timeoutSec: sec });
                }
              }}
            />{" "}
            {t("agt.work.minShort")}
          </span>
        ) : (
          <span className={`wk-badge ${o}`}>{t(`rules.outcome.${o}`)}</span>
        );
        return (
          <Exit
            key={o}
            {...ctx}
            badge={badge}
            label={t("rules.work.outcomeN", { n: num, outcome: t(`rules.outcome.${o}`) })}
            absent={!declared.includes(o) ? "gone" : o === "ok" ? "go" : "fail"}
            steps={step.on?.[o]}
            prefix={`${num}${t(`rules.branch.letter.${o}`)}.`}
            onChange={(list) => onChange(withOutcome(step, o, list))}
          />
        );
      })}
    </div>
  );
}

interface ExitProps extends Context {
  badge: ReactNode;
  label: string;
  /** Что будет без ветки: дальше, сбой; gone — исхода больше нет, ветку надо убрать */
  absent: "go" | "fail" | "gone";
  steps: RuleStep[] | undefined;
  prefix: string;
  onChange: (steps: RuleStep[] | undefined) => void;
}
/** Что дальше: одна строка. Вложенный список — только когда здесь выполняют свои задания. */
function Exit({ badge, label, absent, steps, prefix, onChange, ...ctx }: ExitProps) {
  const t = useT();
  const { depth = 0, inLoop = false } = ctx;
  const deepest = useDeepest();
  const { control } = useSystem();
  const { question, ask } = useDropQuestion();
  // Один переход бывает и выбором в строке, и пунктом своего списка
  const [own, setOwn] = useState(false);
  const only = steps?.length === 1 ? steps[0] : undefined;
  const value = !steps ? "" : only && isJump(only) && !own ? only.control : steps.length ? "steps" : "go";
  const choose = (v: string) => {
    setOwn(v === "steps");
    if (v === "") onChange(undefined);
    else if (v === "steps") onChange([NOT_CHOSEN]);
    else onChange(v === "continue" || v === "break" ? [{ control: v }] : []);
  };
  return (
    <div className="wk-out">
      <div className="wk-out-line">
        {badge}
        <Icon name="chevron-right" />
        <select
          aria-label={label}
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            ask(worksIn(steps ?? []), () => choose(v));
          }}
        >
          <option value="">{t(`rules.work.${absent}`)}</option>
          {(absent !== "go" || value === "go") && <option value="go">{t("rules.work.go")}</option>}
          {/* Переход — тоже вложенный пункт: глубже предела его не поставить */}
          {depth < deepest && (
            <>
              {/* Уже выбранный переход виден, даже если система его больше не объявляет */}
              {inLoop &&
                JUMPS.filter((x) => control(x) || x === value).map((x) => (
                  <option key={x} value={x}>
                    {t(`rules.ctl.${x}`)}
                  </option>
                ))}
              <option value="steps">{t("rules.work.steps")}</option>
            </>
          )}
        </select>
      </div>
      {value === "steps" && steps && (
        <div className="rl-br">
          <FlowList
            {...ctx}
            steps={steps.filter((x) => !isNotChosen(x))}
            prefix={prefix}
            depth={depth + 1}
            onChange={(list) => onChange(list.length ? list : [NOT_CHOSEN])}
          />
        </div>
      )}
      {question}
    </div>
  );
}
