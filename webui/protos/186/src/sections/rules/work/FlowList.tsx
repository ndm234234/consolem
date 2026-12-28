import { Fragment, useState, type ReactNode } from "react";
import { Row } from "../scheme/Row";
import type { RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Icon } from "../../../ui/Icon";
import type { StepContext } from "../editor/context";
import { GroupedSelect } from "../editor/GroupedSelect";
import { InsertSelect } from "../editor/PlusSelect";
import { StepFields } from "../editor/StepFields";
import { keepTarget, optionId } from "../editor/StepKind";
import { useDropQuestion } from "../editor/useDropQuestion";
import { useMoves } from "../editor/useMoves";
import { DEPTH_MAX, hasBranches, isControl } from "../model";
import { yesNo } from "../waits";
import { IconButton, NumberInput } from "../parts";
import { useReference } from "../queries";
import { CallFields } from "./CallFields";
import {
  canRepeat,
  changeTask,
  intoLoop,
  isEndless,
  isJump,
  isLoop,
  isNotChosen,
  isTask,
  loopBeside,
  NOT_CHOSEN,
  OUTCOMES,
  outOfLoop,
  ROUNDS_MAX,
  worksIn,
  worksUnder,
} from "./flow";
import { usePage } from "../view";
import { OutcomeSelect, outcomesOf, outcomeValue } from "./OutcomeSelect";
import type { Tasks } from "./tasks";
import { useNewItem } from "./useNewItem";

interface Context extends StepContext {
  /** null — ещё не прочитаны */
  tasks: Tasks | null;
  depth?: number;
  inLoop?: boolean;
}
interface ListProps extends Context {
  steps: readonly RuleStep[];
  prefix?: string;
  onChange: (steps: RuleStep[]) => void;
  /** Вынести пункт из повтора: есть только у списка самого повтора */
  onOut?: (i: number) => void;
}
/** Задания и действия по порядку: строка на каждое, под ней — только те исходы, которые настроили. */
export function FlowList({ steps, prefix = "", onChange, onOut, ...ctx }: ListProps) {
  const { tasks, words, depth = 0, inLoop = false } = ctx;
  const t = useT();
  const { open } = usePage();
  const { control } = useSystem();
  const { deepest, kindsAt, optionsAt, pick, dialog } = useNewItem(ctx.content, tasks);
  const options = kindsAt(depth, inLoop);
  const toAdd = optionsAt(depth, inLoop);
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
  const add = (at: number, id: string) =>
    pick(id, (made) => {
      focusOn(at, "kind");
      onChange(steps.toSpliced(at, 0, made));
    });
  const replace = (i: number, step: RuleStep, id: string) => {
    const option = options.find((o) => o.id === id);
    const made = option?.make();
    if (!made) return;
    const next = keepTarget(made, step, words, option?.kinds);
    if (isTask(step) && isTask(next)) {
      const changed = changeTask(step, next, tasks?.get(next.kind)?.outcomes ?? OUTCOMES);
      ask("work.drop", changed.lost, () => put(i, changed.step));
    } else if (hasBranches(step) && hasBranches(next)) put(i, { ...next, yes: step.yes ?? [], no: step.no ?? [] });
    else ask("work.drop", worksUnder(step), () => put(i, next));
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
        const id = optionId(step);
        const hasOn = isTask(step) && Object.keys(step.on ?? {}).length > 0;
        const outcomes = isTask(step) && (opened.includes(step) || hasOn);
        return (
          <Fragment key={i}>
            <InsertSelect
              label={t("rules.insert.beforeWork", { n: num })}
              options={toAdd}
              onChange={(id) => add(i, id)}
            />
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
              ) : (
                <div className="rl-f wk-kind">
                  <GroupedSelect
                    ref={taker(i, "kind")}
                    label={t("rules.work.kind", { n: num })}
                    value={id}
                    unknown={isControl(step) ? words.step(step) : t("rules.absent", { name: words.actionHead(step) })}
                    options={options}
                    onChange={(next) => replace(i, step, next)}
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
              {isTask(step) && task && <CallFields key={id} step={step} task={task} onChange={set} />}
              {!isTask(step) && !isLoop(step) && !isJump(step) && (
                <StepFields
                  {...ctx}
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
                    ask("work.drop", worksUnder(step), () => {
                      const cleared: RuleRunWork = { ...step };
                      delete cleared.on;
                      setOpened((was) => was.filter((x) => x !== step));
                      onChange(steps.with(i, cleared));
                    })
                  }
                >
                  {t("agt.work.resetOutcomes")}
                </button>
              )}
              {control("loop") && !inLoop && canRepeat(step, depth, deepest) && (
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
                  onClick={() => ask("work.drop", worksUnder(step), () => onChange(steps.toSpliced(i, 1)))}
                />
              </div>
            </Row>
            <Inner
              key={id}
              {...ctx}
              step={step}
              num={num}
              outcomes={outcomes}
              onChange={(next) => {
                // Последнюю ветку сняли — строки исходов остаются на месте
                set(next);
                if (isTask(next)) setOpened((was) => [...was, next]);
              }}
              // С последним пунктом уходит и повтор, а с ним — ветка «раунды кончились»
              onOut={(k) =>
                ask("work.drop", isLoop(step) && step.steps.length === 1 ? worksIn(step.onExhausted ?? []) : 0, () => {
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
            onChange={(id) => add(steps.length, id)}
          />
        </div>
      </div>
      {question}
      {dialog}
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
/** Что вложено в пункт: исходы задания, раунды повтора, «да» и «нет». */
function Inner({ step, num, outcomes, onChange, onOut, ...ctx }: InnerProps) {
  const t = useT();
  const { depth = 0, checks } = ctx;
  if (isTask(step)) return outcomes && <Outcomes {...ctx} step={step} num={num} onChange={onChange} />;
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
  return yesNo(step).map(([b, inner]) => {
    const title = t(`rules.branch.${step.control}.${b}`);
    return (
      <div className="rl-br" key={b} role="group" aria-label={title}>
        <div className="rl-brh">{title}</div>
        {!inner.length && <p className="sub rl-nothing">{t("rules.work.go")}</p>}
        <FlowList
          {...ctx}
          checks={above}
          steps={inner}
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
  return (
    <div className="wk-outs">
      {outcomesOf(step, ctx.tasks?.get(step.kind)?.outcomes).map(({ outcome: o, absent, steps, put }) => (
        <Exit
          key={o}
          {...ctx}
          badge={<span className={`wk-badge ${o}`}>{t(`rules.outcome.${o}`)}</span>}
          label={t("rules.work.outcomeN", { n: num, outcome: t(`rules.outcome.${o}`) })}
          absent={absent}
          steps={steps}
          prefix={`${num}${t(`rules.branch.letter.${o}`)}.`}
          onChange={(list) => onChange(put(list))}
        />
      ))}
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
  const { depth = 0, inLoop = false } = ctx;
  const deepest = useReference()?.limits.ruleDepth ?? DEPTH_MAX;
  // Один переход бывает и выбором в строке, и пунктом своего списка
  const [own, setOwn] = useState(false);
  return (
    <div className="wk-out">
      <OutcomeSelect
        {...{ badge, label, absent, steps, own, inLoop }}
        canNest={depth < deepest}
        onChange={(list, isOwn) => {
          setOwn(isOwn);
          onChange(list);
        }}
      />
      {steps && outcomeValue(steps, own) === "steps" && (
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
    </div>
  );
}
