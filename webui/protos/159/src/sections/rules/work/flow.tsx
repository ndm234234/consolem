import { createContext, Fragment, use, type ReactNode } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { emptyRule } from "../../../core/ruleContent";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton, NumberInput } from "../parts";
import { GroupedSelect } from "../editor/GroupedSelect";
import type { StepContext } from "../editor/context";
import { StepFields } from "../editor/StepFields";
import { optionId, useStepOptions } from "../editor/StepKind";
import { useExample } from "../editor/useExample";
import { isControl } from "../model";
import { useProblems } from "../ruleIssue";
import { useRuleWords } from "../words";
import { usePage } from "../view";
import { OpenPart } from "./OpenPart";
import {
  OUTCOME_TEXT,
  OUTCOMES,
  taskOf,
  useWork,
  worksIn,
  type ActItem,
  type Item,
  type Jump,
  type LoopItem,
  type Outcome,
  type RunItem,
} from "./data";
import { plural, useNouns } from "./names";

// ── Ход сценария: список, который правят, и схема, которую читают ──

const DEPTH = 5;
const LETTER: Record<Outcome, string> = { ok: "а", rejected: "б", stagnation: "в", failed: "г" };
const JUMP_TEXT: Record<Jump, string> = {
  continue: "Начать следующий раунд",
  break: "Закончить повтор",
  abort: "Остановить сценарий",
};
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
}
/** Действия сценария читают и проверяют как шаги правила с ручным запуском: события у сценария нет. */
const asRule = (name: string, items: readonly Item[]): RuleContent => ({
  ...emptyRule("manual", name || "—"),
  steps: worksIn(items).flatMap((x) => (x.c === "act" ? [x.step] : [])),
});
const Steps = createContext<StepContext | null>(null);
export function StepsOf({ name, items, children }: { name: string; items: readonly Item[]; children: ReactNode }) {
  const content = asRule(name, items);
  const words = useRuleWords([content]);
  const example = useExample(null, content, words);
  return <Steps value={{ content, words, selfId: null, example, checks: [] }}>{children}</Steps>;
}
/** Чего не хватает действиям сценария: первое замечание. */
export function useActProblem(name: string, items: readonly Item[]): string {
  const content = asRule(name, items);
  const problems = useProblems(useRuleWords([content]), [content]);
  return content.steps.length ? (problems.of(content, null)[0] ?? "") : "";
}

/** Один список на правила и сценарии: задания и действия. У сценария задания — первыми. */
function useItemOptions(inLoop: boolean, depth: number) {
  const ctx = use(Steps);
  const { part } = useNouns();
  const all = useStepOptions(ctx?.content ?? emptyRule("manual", ""), 0).filter((o) => !o.id.startsWith("c:"));
  const tasks = all.filter((o) => o.id.startsWith("w:"));
  const works = [...tasks, ...all.filter((o) => !tasks.includes(o))];
  const control = [
    ...(depth < DEPTH
      ? [{ id: "loop", label: `Повторять ${part.many.toLowerCase()} и действия`, group: "Повтор и остановка" }]
      : []),
    ...(["continue", "break", "abort"] as const)
      .filter((c) => c === "abort" || inLoop)
      .map((c) => ({ id: c as string, label: JUMP_TEXT[c], group: "Повтор и остановка" })),
  ];
  const make = (id: string): Item | null => {
    if (id === "loop") return { c: "loop", max: 3, items: [], out: [{ c: "abort" }] };
    if (control.some((o) => o.id === id)) return { c: id as Jump };
    const step = works.find((o) => o.id === id)?.make();
    if (!step || isControl(step)) return null;
    const task = taskOf(step);
    return task === null ? { c: "act", step } : { c: "run", part: task };
  };
  return { works, control, make };
}
const idOf = (x: Item) => (x.c === "run" ? `w:${x.part}` : x.c === "act" ? optionId(x.step) : x.c);

/** Задания и действия по порядку: строка на каждое, под ней — только те исходы, которые настроили. */
export function FlowList({ items, prefix = "", depth = 0, inLoop = false, onChange }: ListProps) {
  const { works, control, make } = useItemOptions(inLoop, depth);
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
  return (
    <>
      {items.map((item, i) => {
        const num = `${prefix}${i + 1}`;
        const set = (next: Item) => onChange(items.with(i, next));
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
                    onChange={(max) => set({ ...item, max })}
                  />{" "}
                  {plural(item.max, "раунда", "раундов", "раундов")}
                </div>
              ) : (
                <div className="rl-f wk-kind">
                  <GroupedSelect
                    label={`Что делает пункт ${num}`}
                    value={idOf(item)}
                    unknown={
                      item.c === "run" ? item.part : item.c === "act" ? (ctx?.words.actionHead(item.step) ?? "") : ""
                    }
                    options={[...works, ...control]}
                    onChange={(id) => {
                      const next = make(id);
                      if (next) set(next.c === "run" && item.c === "run" && item.on ? { ...next, on: item.on } : next);
                    }}
                  />
                  {item.c === "run" && <OpenPart id={item.part} />}
                </div>
              )}
              {item.c === "act" && ctx && (
                <StepFields
                  {...ctx}
                  step={item.step}
                  onChange={(step) => !isControl(step) && set({ ...item, step })}
                  onAdd={(step) => !isControl(step) && onChange(items.toSpliced(i + 1, 0, { c: "act", step }))}
                />
              )}
              <span className="wk-gap" />
              {(item.c === "run" || item.c === "act") && !item.on && (
                <button type="button" className="lk lk-act" onClick={() => set({ ...item, on: {} })}>
                  Настроить исходы
                </button>
              )}
              <IconButton icon="arrow-up" label={`Выше: пункт ${num}`} disabled={!i} onClick={() => move(i, -1)} />
              <IconButton
                icon="arrow-down"
                label={`Ниже: пункт ${num}`}
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
              />
              <IconButton icon="x" label={`Убрать пункт ${num}`} onClick={() => onChange(items.toSpliced(i, 1))} />
            </div>
            {(item.c === "run" || item.c === "act") && item.on && (
              <Outcomes item={item} num={num} depth={depth} inLoop={inLoop} onChange={set} />
            )}
            {item.c === "loop" && <Loop item={item} num={num} depth={depth} onChange={set} />}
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
            options={works}
            onChange={add}
          />
        </div>
        <div className="rl-addev">
          <GroupedSelect
            label="Добавить повтор или остановку"
            value=""
            first="Повтор или остановка…"
            unknown=""
            options={control}
            onChange={add}
          />
        </div>
      </div>
    </>
  );
}
interface OutcomesProps {
  item: RunItem | ActItem;
  num: string;
  depth: number;
  inLoop: boolean;
  onChange: (item: RunItem | ActItem) => void;
}
/** Строка на исход: что делать. Вложенный список — только когда исход выполняет свои задания. */
function Outcomes({ item, num, depth, inLoop, onChange }: OutcomesProps) {
  const { parts } = useWork();
  const { part } = useNouns();
  // Действие либо выполнено, либо нет
  const declared: readonly Outcome[] =
    item.c === "act" ? ["ok", "failed"] : (parts.find((p) => p.id === item.part)?.outcomes ?? OUTCOMES);
  const set = (o: Outcome, list: Item[] | undefined) => {
    const on = { ...item.on };
    if (list) on[o] = list;
    else delete on[o];
    onChange({ ...item, on });
  };
  return (
    <div className="wk-outs">
      {declared.map((o) => {
        const list = item.on?.[o];
        const only = list?.length === 1 ? list[0] : undefined;
        const value = !list ? "" : only && only.c !== "run" && only.c !== "act" && only.c !== "loop" ? only.c : "steps";
        return (
          <div key={o} className="wk-out">
            <div className="wk-out-line">
              <span className={`wk-badge ${o}`}>{OUTCOME_TEXT[o]}</span>
              <Icon name="chevron-right" />
              <select
                aria-label={`Пункт ${num}, исход «${OUTCOME_TEXT[o]}»`}
                value={value}
                onChange={(e) => {
                  const v = e.target.value;
                  set(o, v === "" ? undefined : v === "steps" ? [] : [{ c: v as Jump }]);
                }}
              >
                <option value="">{o === "ok" ? "Продолжить сценарий" : "Закончить сценарий со сбоем"}</option>
                {inLoop && <option value="continue">{JUMP_TEXT.continue}</option>}
                {inLoop && <option value="break">{JUMP_TEXT.break}</option>}
                <option value="abort">{JUMP_TEXT.abort}</option>
                {depth < DEPTH - 1 && <option value="steps">Выполнить {part.many.toLowerCase()} или действия</option>}
              </select>
            </div>
            {value === "steps" && list && (
              <div className="rl-br">
                <FlowList
                  items={list}
                  prefix={`${num}${LETTER[o]}.`}
                  depth={depth + 1}
                  inLoop={inLoop}
                  onChange={(next) => set(o, next)}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
function Loop(props: { item: LoopItem; num: string; depth: number; onChange: (item: LoopItem) => void }) {
  const { item, num, depth, onChange } = props;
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
        />
      </div>
      <div className="rl-br">
        <div className="rl-brh">Если раунды кончились</div>
        {!item.out.length && <p className="sub">Продолжить сценарий</p>}
        <FlowList
          items={item.out}
          prefix={`${num}к.`}
          depth={depth + 1}
          onChange={(out) => onChange({ ...item, out })}
        />
      </div>
    </>
  );
}

/** Схема: тот же ход сверху вниз. Только чтение, щелчок открывает карточку. */
export function FlowScheme({ items }: { items: readonly Item[] }) {
  const { partName } = useWork();
  const words = use(Steps)?.words;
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
              {x.on && (
                <ul className="wk-exits">
                  {OUTCOMES.filter((o) => x.on?.[o]).map((o) => (
                    <li key={o}>
                      <span className={`wk-badge ${o}`}>{OUTCOME_TEXT[o]}</span>
                      <Icon name="chevron-right" />
                      <FlowScheme items={x.on?.[o] ?? []} />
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
                {x.out.length ? <FlowScheme items={x.out} /> : <span>Продолжить сценарий</span>}
              </div>
            </div>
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
