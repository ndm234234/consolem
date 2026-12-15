import { createContext, Fragment, use, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { emptyRule } from "../../../core/ruleContent";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon, type IconName } from "../../../ui/Icon";
import { IconButton, NumberInput } from "../parts";
import { GroupedSelect } from "../editor/GroupedSelect";
import type { StepContext } from "../editor/context";
import { StepFields } from "../editor/StepFields";
import { optionId, useStepOptions } from "../editor/StepKind";
import { useExample } from "../editor/useExample";
import { hasBranches, isControl } from "../model";
import { useReference } from "../queries";
import { useProblems } from "../ruleIssue";
import { useRuleWords } from "../words";
import { usePage } from "../view";
import { CallFields, Hints } from "./CallFields";
import { asRule } from "./issues";
import { OpenObject } from "./OpenPart";
import {
  OUTCOME_TEXT,
  OUTCOMES,
  SCENARIO_DEPTH,
  canRepeat,
  intoLoop,
  loopBeside,
  outOfLoop,
  TODO,
  flowProblem,
  isJump,
  useWork,
  worksIn,
  type CtlItem,
  type Input,
  type Item,
  type Jump,
  type LoopItem,
  type Outcome,
  type RunItem,
  type Scenario,
} from "./data";
import { plural, useNouns } from "./names";

// ── Ход сценария: список, который правят, и схема, которую читают ──

/** Конец сценария раньше срока: есть не у каждой системы */
const useCanEnd = () => useReference()?.ruleControls.some((c) => c.control === "abort") ?? false;
/** Вложенность, которую исполняет система */
const useDepth = () => useReference()?.limits.ruleDepth ?? SCENARIO_DEPTH;
const CTL_ICON: Partial<Record<CtlItem["step"]["control"], IconName>> = {
  ask: "message-square",
  escalate: "bell",
  check: "search",
};
const BRANCHED = new Set(["c:waitEvent", "c:ask", "c:check"]);
const LETTER: Record<Outcome, string> = { ok: "а", rejected: "б", stagnation: "в", failed: "г" };
const JUMP_TEXT: Record<Jump, string> = {
  continue: "Начать следующий раунд",
  break: "Закончить повтор",
  abort: "Закончить сценарий успешно",
};
const GO = "Продолжить сценарий";
const FAIL = "Закончить сценарий со сбоем";
export const rounds = (n: number) => `${n} ${plural(n, "раунда", "раундов", "раундов")}`;

/** Сценарий одной фразой — для подзаголовка и подсказки. */
export function useSay() {
  const { partName } = useWork();
  const words = useRuleWords([]);
  const say = (items: readonly Item[]): string =>
    items
      .flatMap((x) =>
        x.c === "run"
          ? [partName(x.part)]
          : x.c === "act"
            ? [words.actionHead(x.step)]
            : x.c === "ctl"
              ? [words.step(x.step)]
              : x.c === "loop"
                ? [`повтор до ${rounds(x.max)} (${say(x.items)})`]
                : [],
      )
      .join(" → ");
  return say;
}

interface ListProps {
  items: Item[];
  prefix?: string;
  depth?: number;
  inLoop?: boolean;
  onChange: (items: Item[]) => void;
  /** Вынести пункт из повтора: есть только у списка самого повтора */
  onOut?: (i: number) => void;
}
const BESIDE = {
  above: "Добавить в повтор выше",
  below: "Добавить в повтор ниже",
  new: "Повторять этот пункт, не больше 3 раундов",
};
const Steps = createContext<StepContext | null>(null);
interface StepsProps {
  name: string;
  items: readonly Item[];
  inputs: readonly Input[];
  children: ReactNode;
}
export function StepsOf({ name, items, inputs, children }: StepsProps) {
  const content = asRule(name, items);
  const words = useRuleWords([content]);
  const example = useExample(null, content, words);
  return (
    <Hints value={inputs.filter((f) => f.name).map((f) => `{${f.name}}`)}>
      <Steps value={{ content, words, selfId: null, example, checks: [] }}>{children}</Steps>
    </Hints>
  );
}
/** Чего не хватает пунктам сценария: первое замечание. */
export function useActProblem(s: Scenario | undefined): string {
  const { parts } = useWork();
  const content = asRule(s?.name ?? "", s?.items ?? []);
  const problems = useProblems(useRuleWords([content]), [content]);
  if (!s || !content.steps.length) return "";
  const fields = s.inputs.map((f) => f.name);
  return flowProblem(s.items, parts) || (problems.of(content, null, fields)[0] ?? "");
}

/** Один список, как у правил: задания, действия, ход выполнения. У сценария задания — первыми. */
function useItemOptions(inLoop: boolean, depth: number) {
  const ctx = use(Steps);
  const { part } = useNouns();
  const t = useT();
  const deepest = useDepth();
  const canEnd = useCanEnd();
  // Следующий пункт и так ждёт конца прежнего, а «Прервать» здесь — «Закончить сценарий успешно»
  // Сценарий не запускает другой сценарий: он запускает задания и действия
  const { parts } = useWork().ready;
  const all = useStepOptions(ctx?.content ?? emptyRule("manual", ""), 0).filter(
    (o) => o.id !== "c:after" && o.id !== "c:abort" && !o.id.startsWith("f:") && !o.id.startsWith("w:"),
  );
  // Задание в сценарии — шаг runWork контракта: оно есть и у системы, которая не объявила rule.runtask для правил
  const tasks = parts.map((p) => ({ id: `w:${p.id}`, label: p.name, group: part.many, alias: p.code ?? p.id }));
  const flow = all.filter((o) => o.id.startsWith("c:") && (depth < deepest || !BRANCHED.has(o.id)));
  const works = all.filter((o) => !o.id.startsWith("c:"));
  const control = [
    // Повтора внутри повтора не бывает: запуск называет один раунд
    ...(depth < deepest && !inLoop
      ? [
          {
            id: "loop",
            label: `Повторять ${part.many.toLowerCase()} и действия`,
            group: t("rules.ctl"),
            alias: "повтор|цикл|раунд|попытка|раз",
          },
        ]
      : []),
    ...(["continue", "break", "abort"] as const)
      .filter((c) => (c === "abort" ? canEnd : inLoop))
      .map((c) => ({ id: c as string, label: JUMP_TEXT[c], group: t("rules.ctl") })),
  ];
  const make = (id: string): Item | null => {
    if (id === "loop") return { c: "loop", max: 3, items: [] };
    if (control.some((o) => o.id === id)) return { c: id as Jump };
    const task = parts.find((p) => `w:${p.id}` === id);
    if (task) return { c: "run", part: task.id };
    const step = all.find((o) => o.id === id)?.make();
    if (!step) return null;
    // События у сценария нет: «объект из события» не подходит
    if (isControl(step)) return { c: "ctl", step: step.control === "check" ? { ...step, target: null } : step };
    return { c: "act", step };
  };
  return { options: [...tasks, ...works, ...flow, ...control], make };
}
const idOf = (x: Item) => (x.c === "run" ? `w:${x.part}` : x.c === "act" || x.c === "ctl" ? optionId(x.step) : x.c);

/** Задания и действия по порядку: строка на каждое, под ней — только те исходы, которые настроили. */
export function FlowList({ items, prefix = "", depth = 0, inLoop = false, onChange, onOut }: ListProps) {
  const deepest = useDepth();
  const { options, make } = useItemOptions(inLoop, depth);
  const { parts } = useWork();
  const ctx = use(Steps);
  const { part } = useNouns();
  const add = (id: string) => {
    const made = make(id);
    if (made) onChange([...items, made]);
  };
  const move = (i: number, by: number) => {
    const next = [...items];
    const [x] = next.splice(i, 1);
    if (x) next.splice(i + by, 0, x);
    onChange(next);
  };
  // Вместе с пунктом пропадёт вложенное — сначала вопрос, как в правиле
  const { question, ask } = useDropQuestion();
  const withQuestion = (item: Item, run: () => void) => ask(worksIn([item]).length - (item.c === "loop" ? 0 : 1), run);
  /** Другое задание: ветки исходов, которых у него нет, система не примет */
  const changeTask = (item: RunItem, next: RunItem) => {
    const outcomes = parts.find((p) => p.id === next.part)?.outcomes ?? OUTCOMES;
    const on = Object.fromEntries(outcomes.flatMap((o) => (item.on?.[o] ? [[o, item.on[o]]] : [])));
    const lost = OUTCOMES.filter((o) => !outcomes.includes(o)).flatMap((o) => item.on?.[o] ?? []);
    ask(worksIn(lost).length, () => set(item, { ...next, on }));
  };
  const set = (item: Item, next: Item) => onChange(items.with(items.indexOf(item), next));
  return (
    <>
      {items.map((item, i) => {
        const num = `${prefix}${i + 1}`;
        const put = (next: Item) => set(item, next);
        return (
          <Fragment key={i}>
            <div className="rl-row" role="group" aria-label={`Пункт ${num}`}>
              <div className="rl-n">{num}</div>
              {item.c === "loop" ? (
                <div className="wk-loop">
                  <Icon name="refresh-cw" /> Повторять, не больше{" "}
                  <NumberInput
                    label="Не больше раундов"
                    min={1}
                    max={32}
                    value={item.max}
                    onChange={(max) => put({ ...item, max })}
                  />{" "}
                  {plural(item.max, "раунда", "раундов", "раундов")}
                </div>
              ) : (
                <div className="rl-f wk-kind">
                  <GroupedSelect
                    label={`Что делает пункт ${num}`}
                    value={idOf(item)}
                    unknown={
                      item.c === "run"
                        ? item.part
                        : item.c === "act"
                          ? (ctx?.words.actionHead(item.step) ?? "")
                          : item.c === "ctl"
                            ? (ctx?.words.step(item.step) ?? "")
                            : ""
                    }
                    options={options}
                    onChange={(id) => {
                      const next = make(id);
                      if (!next) return;
                      if (next.c === "run" && item.c === "run" && item.on) changeTask(item, next);
                      else if (next.c === "ctl" && item.c === "ctl" && hasBranches(next.step) && hasBranches(item.step))
                        put({ ...item, step: next.step });
                      else withQuestion(item, () => put(next));
                    }}
                  />
                  {item.c === "run" && <OpenObject page={{ type: "part", id: item.part }} />}
                </div>
              )}
              {item.c === "run" && (
                <CallFields
                  inputs={parts.find((p) => p.id === item.part)?.inputs ?? []}
                  call={item}
                  timeoutMin={parts.find((p) => p.id === item.part)?.timeoutMin}
                  onChange={({ params, timeoutMin }) =>
                    put({
                      c: "run",
                      part: item.part,
                      ...(item.on && { on: item.on }),
                      ...(params && { params }),
                      ...(timeoutMin !== undefined && { timeoutMin }),
                    })
                  }
                />
              )}
              {item.c === "act" && ctx && (
                <StepFields
                  {...ctx}
                  step={item.step}
                  onChange={(step) => !isControl(step) && put({ ...item, step })}
                  onAdd={(step) => !isControl(step) && onChange(items.toSpliced(i + 1, 0, { c: "act", step }))}
                />
              )}
              {item.c === "ctl" && ctx && (
                <StepFields
                  {...ctx}
                  step={item.step}
                  onChange={(step) => isControl(step) && put({ ...item, step })}
                  onAdd={() => undefined}
                />
              )}
              <span className="wk-gap" />
              {item.c === "run" && !item.on && (
                <button type="button" className="lk lk-act" onClick={() => put({ ...item, on: {} })}>
                  Настроить исходы
                </button>
              )}
              {!inLoop && canRepeat(item, depth, deepest) && (
                <button
                  type="button"
                  className="lk lk-act"
                  aria-label={`В повтор: пункт ${num}`}
                  title={BESIDE[loopBeside(items, i)]}
                  onClick={() => onChange(intoLoop(items, i))}
                >
                  В повтор
                </button>
              )}
              {onOut && !isJump(item) && (
                <button
                  type="button"
                  className="lk lk-act"
                  aria-label={`Из повтора: пункт ${num}`}
                  title="Выполнять один раз. Переходы «следующий раунд» и «закончить повтор» уберутся"
                  onClick={() => onOut(i)}
                >
                  Из повтора
                </button>
              )}
              <IconButton icon="arrow-up" label={`Выше: пункт ${num}`} disabled={!i} onClick={() => move(i, -1)} />
              <IconButton
                icon="arrow-down"
                label={`Ниже: пункт ${num}`}
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
              />
              <IconButton
                icon="x"
                label={`Убрать пункт ${num}`}
                onClick={() => withQuestion(item, () => onChange(items.toSpliced(i, 1)))}
              />
            </div>
            {item.c === "run" && item.on && (
              <Outcomes item={item} num={num} depth={depth} inLoop={inLoop} onChange={put} />
            )}
            {item.c === "ctl" && <Branches item={item} num={num} depth={depth} inLoop={inLoop} onChange={put} />}
            {item.c === "loop" && (
              <Loop
                item={item}
                num={num}
                depth={depth}
                onChange={put}
                onOut={(k) =>
                  // С последним пунктом уходит и повтор, а с ним — ветка «раунды кончились»
                  ask(item.items.length === 1 ? worksIn(item.out ?? []).length : 0, () =>
                    onChange(outOfLoop(items, i, k)),
                  )
                }
              />
            )}
          </Fragment>
        );
      })}
      <div className="rl-foot">
        <div className="rl-addev">
          <GroupedSelect
            label={`Добавить ${part.acc}`}
            value=""
            first={`Добавить ${part.acc}…`}
            unknown=""
            options={options}
            onChange={add}
          />
        </div>
      </div>
      {question}
    </>
  );
}
/** Правка уберёт вложенные пункты: сначала вопрос. */
function useDropQuestion() {
  const [asking, setAsking] = useState<{ n: number; run: () => void } | null>(null);
  const ask = (n: number, run: () => void) => {
    if (n > 0) setAsking({ n, run });
    else run();
  };
  const question = asking && (
    <Confirm title="Убрать вложенное?" action="Убрать" onConfirm={asking.run} onClose={() => setAsking(null)}>
      <p>
        Эта правка уберёт {asking.n} {plural(asking.n, "вложенный пункт", "вложенных пункта", "вложенных пунктов")}.
      </p>
      <p className="sub">До «Применить» правку можно сбросить.</p>
    </Confirm>
  );
  return { ask, question };
}
/** Ветки «да» и «нет» у вопроса, проверки и ожидания события. */
function Branches(props: {
  item: CtlItem;
  num: string;
  depth: number;
  inLoop: boolean;
  onChange: (item: CtlItem) => void;
}) {
  const { item, num, depth, inLoop, onChange } = props;
  const { step } = item;
  const t = useT();
  const ctx = use(Steps);
  if (!hasBranches(step)) return null;
  const inner = ctx && step.control === "check" ? { ...ctx, checks: [...ctx.checks, step.what] } : ctx;
  return (
    <Steps value={inner}>
      {(["yes", "no"] as const).map((b) => {
        const title = t(`rules.branch.${step.control}.${b}`);
        return (
          <div className="rl-br" key={b} role="group" aria-label={title}>
            <div className="rl-brh">{title}</div>
            {!item[b]?.length && <p className="sub rl-nothing">{GO}</p>}
            <FlowList
              items={item[b] ?? []}
              prefix={`${num}${t(`rules.branch.letter.${b}`)}.`}
              depth={depth + 1}
              inLoop={inLoop}
              onChange={(next) => onChange({ ...item, [b]: next })}
            />
          </div>
        );
      })}
    </Steps>
  );
}
interface OutcomesProps {
  item: RunItem;
  num: string;
  depth: number;
  inLoop: boolean;
  onChange: (item: RunItem) => void;
}
/** Строка на исход: что делать. */
function Outcomes({ item, num, depth, inLoop, onChange }: OutcomesProps) {
  const { parts } = useWork();
  const declared: readonly Outcome[] = parts.find((p) => p.id === item.part)?.outcomes ?? OUTCOMES;
  // Исход, которого у задания больше нет, виден, пока его ветку не убрали
  const shown = OUTCOMES.filter((o) => declared.includes(o) || item.on?.[o]);
  const set = (o: Outcome, list: Item[] | undefined) => {
    const on = { ...item.on };
    if (list) on[o] = list;
    else delete on[o];
    onChange({ ...item, on });
  };
  return (
    <div className="wk-outs">
      {shown.map((o) => (
        <Exit
          key={o}
          badge={<span className={`wk-badge ${o}`}>{OUTCOME_TEXT[o]}</span>}
          label={`Пункт ${num}, исход «${OUTCOME_TEXT[o]}»`}
          absent={!declared.includes(o) ? "Убрать: у задания такого исхода больше нет" : o === "ok" ? GO : FAIL}
          items={item.on?.[o]}
          prefix={`${num}${LETTER[o]}.`}
          depth={depth}
          inLoop={inLoop}
          onChange={(list) => set(o, list)}
        />
      ))}
    </div>
  );
}
interface ExitProps {
  badge: ReactNode;
  label: string;
  /** Что будет без ветки */
  absent: string;
  items: Item[] | undefined;
  prefix: string;
  depth: number;
  inLoop?: boolean;
  onChange: (items: Item[] | undefined) => void;
}
/** Что дальше: одна строка. Вложенный список — только когда здесь выполняют свои задания. */
function Exit({ badge, label, absent, items, prefix, depth, inLoop = false, onChange }: ExitProps) {
  const { part } = useNouns();
  const deepest = useDepth();
  const canEnd = useCanEnd();
  const { question, ask } = useDropQuestion();
  // Один переход бывает и выбором в строке, и пунктом своего списка
  const [own, setOwn] = useState(false);
  const only = items?.length === 1 ? items[0] : undefined;
  const value = !items ? "" : only && isJump(only) && !own ? only.c : items.length ? "steps" : "go";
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
            ask(worksIn(items ?? []).length, () => {
              setOwn(v === "steps");
              onChange(v === "" ? undefined : v === "steps" ? [TODO] : v === "go" ? [] : [{ c: v as Jump }]);
            });
          }}
        >
          <option value="">{absent}</option>
          {(absent !== GO || value === "go") && <option value="go">{GO}</option>}
          {/* Переход — тоже вложенный пункт: глубже предела его не поставить */}
          {depth < deepest && (
            <>
              {inLoop && <option value="continue">{JUMP_TEXT.continue}</option>}
              {inLoop && <option value="break">{JUMP_TEXT.break}</option>}
              {(canEnd || value === "abort") && <option value="abort">{JUMP_TEXT.abort}</option>}
              <option value="steps">Выполнить {part.many.toLowerCase()} или действия</option>
            </>
          )}
        </select>
      </div>
      {value === "steps" && items && (
        <div className="rl-br">
          <FlowList
            items={items.filter((x) => x.c !== "todo")}
            prefix={prefix}
            depth={depth + 1}
            inLoop={inLoop}
            onChange={(list) => onChange(list.length ? list : [TODO])}
          />
        </div>
      )}
      {question}
    </div>
  );
}
function Loop(props: {
  item: LoopItem;
  num: string;
  depth: number;
  onChange: (item: LoopItem) => void;
  onOut: (i: number) => void;
}) {
  const { item, num, depth, onChange, onOut } = props;
  return (
    <>
      <div className="rl-br wk-body">
        <div className="rl-brh">В каждом раунде</div>
        <FlowList
          items={item.items}
          prefix={`${num}.`}
          depth={depth + 1}
          inLoop
          onChange={(items) => onChange({ ...item, items })}
          onOut={onOut}
        />
      </div>
      <div className="wk-outs">
        <Exit
          badge={<span className="wk-badge">раунды кончились</span>}
          label={`Пункт ${num}, раунды кончились`}
          absent={FAIL}
          items={item.out}
          prefix={`${num}к.`}
          depth={depth}
          onChange={(out) => onChange({ c: "loop", max: item.max, items: item.items, ...(out && { out }) })}
        />
      </div>
    </>
  );
}

/** Схема: тот же ход сверху вниз. Только чтение, щелчок открывает карточку. */
export function FlowScheme({ items }: { items: readonly Item[] }) {
  const { partName } = useWork();
  const words = use(Steps)?.words;
  const t = useT();
  const { open } = usePage();
  return (
    <ol className="wk-sch">
      {!items.length && <li className="sub">Здесь пока пусто</li>}
      {items.map((x, i) => (
        <li key={i}>
          {x.c === "run" || x.c === "act" ? (
            <div className="wk-node-row">
              {x.c === "run" ? (
                <button type="button" className="wk-node" onClick={() => open({ type: "part", id: x.part })}>
                  <Icon name="puzzle" /> {partName(x.part)}
                </button>
              ) : (
                <span className="wk-node act">
                  <Icon name="zap" /> {words?.step(x.step)}
                </span>
              )}
              {x.c === "run" && x.on && (
                <ul className="wk-exits">
                  {OUTCOMES.filter((o) => x.on?.[o]).map((o) => (
                    <li key={o}>
                      <span className={`wk-badge ${o}`}>{OUTCOME_TEXT[o]}</span>
                      <Icon name="chevron-right" />
                      {x.on?.[o]?.length ? <FlowScheme items={x.on[o]} /> : <span>{GO}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : x.c === "ctl" ? (
            <div className="wk-node-row">
              <span className="wk-node act">
                <Icon name={CTL_ICON[x.step.control] ?? "clock"} /> {words?.step(x.step)}
              </span>
              {hasBranches(x.step) && (
                <ul className="wk-exits">
                  {(["yes", "no"] as const).map((b) => (
                    <li key={b}>
                      <span className="wk-badge">
                        {hasBranches(x.step) && t(`rules.branch.${x.step.control}.${b}`)}
                      </span>
                      <Icon name="chevron-right" />
                      {x[b]?.length ? <FlowScheme items={x[b]} /> : <span>{GO}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : x.c === "loop" ? (
            <div className="wk-cycle">
              <div className="wk-cycle-h">
                <Icon name="refresh-cw" /> Повторять, не больше {rounds(x.max)}
              </div>
              <FlowScheme items={x.items} />
              <div className="wk-cycle-f">
                <span className="sub">Раунды кончились</span>
                <Icon name="chevron-right" />
                {x.out?.length ? <FlowScheme items={x.out} /> : <span>{x.out ? GO : FAIL}</span>}
              </div>
            </div>
          ) : x.c === "todo" ? (
            <span className="sub">Не выбрано</span>
          ) : (
            <span className={`wk-jump ${x.c}`}>
              <Icon name={x.c === "continue" ? "rotate-ccw" : x.c === "break" ? "check" : "x"} /> {JUMP_TEXT[x.c]}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Подвал правки: сервера у прототипа нет, «Применить» держит правку до перезагрузки. */
interface FootProps {
  what: string;
  /** Чего не хватает, чтобы применить */
  need?: string;
  /** Что не так с действием: словами проверки правила */
  problem?: string;
  fresh?: boolean;
  onReset: () => void;
  onApply: () => void;
}
export function WorkFoot({ what, need = "", problem = "", fresh = false, onReset, onApply }: FootProps) {
  return (
    <div className="main-actions bk-foot card-foot">
      <span className="sub bk-foot-text">
        Не применено: <b>{what}</b>
        {need && `. Заполнить: ${need}`}
        {problem && `. ${problem}`}
      </span>
      <span className="tfoot-gap" />
      <Button small onClick={onReset}>
        {fresh ? "Не создавать" : "Сбросить"}
      </Button>
      <Button small primary disabled={need !== "" || problem !== ""} onClick={onApply}>
        {fresh ? "Создать" : "Применить"}
      </Button>
    </div>
  );
}
