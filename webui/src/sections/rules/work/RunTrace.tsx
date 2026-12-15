import { useState } from "react";
import type { RuleFire, RuleFireStepsItem } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { StepLine } from "../FireTrace";
import type { TraceText } from "../useTraceText";
import { usePage } from "../view";
import { useTaskUnits } from "./objects";
import { TASK_ICON } from "./runLook";
import { isTaskStep, lastTask, outcomeOf, type Round, type TraceItem } from "./runs";

type Look = keyof typeof TASK_ICON;
const INDENT = 18;
/** Задание пропущенного запуска не выполнялось: исход в записи — только предположение. */
const lookOf = (s: RuleFireStepsItem, { result }: RuleFire): Look => {
  if (s.state === "waiting") return "now";
  if (s.state === "skip") return result === "cancelled" ? "cancelled" : "skipped";
  return outcomeOf(s) ?? "cancelled";
};
function useLookText() {
  const t = useT();
  return (look: Look) =>
    look === "now" || look === "cancelled" || look === "skipped"
      ? t(`work.run.task.${look}`)
      : t(`rules.outcome.${look}`);
}

interface LineProps {
  name: string;
  /** uid задания: имя — ссылка на его карточку */
  task: string;
  look: Look;
  why: string;
  depth?: number;
}
/** Задание запуска: чем закончилось и почему. */
export function TaskLine({ name, task, look, why, depth = 0 }: LineProps) {
  const { open } = usePage();
  const lookText = useLookText();
  const known = useTaskUnits().units?.some((u) => u.uid === task);
  return (
    <li
      className={look === "now" ? "wk-line now" : "wk-line"}
      style={depth ? { marginInlineStart: depth * INDENT } : undefined}
    >
      <span className={`rl-sym wk-st ${look}`} aria-hidden="true">
        <Icon name={TASK_ICON[look]} />
      </span>
      <span className="wk-line-t">
        {known ? (
          <button type="button" className="lk" onClick={() => open({ type: "task", id: task })}>
            {name}
          </button>
        ) : (
          name
        )}{" "}
        <span className="wk-badge">{lookText(look)}</span>
        {why && <span className="wk-note">{why}</span>}
      </span>
    </li>
  );
}

interface Props {
  items: readonly TraceItem[];
  fire: RuleFire;
  text: TraceText;
  fill: (text: string) => string;
}
/** Ход запуска по заданиям; раунды повтора сворачиваются. */
export function TraceList({ items, ...own }: Props) {
  const { text } = own;
  const base = Math.min(...items.map((x) => x.step.depth));
  return (
    <ul className="rl-tl">
      {items.map((x, i) => {
        const { step, rounds } = x;
        const depth = step.depth - base;
        if (rounds) {
          const why = text.message(step.reason ?? (step.note?.code === "loop.exhausted" ? step.note : null));
          return (
            <li key={i} className="wk-rounds" style={depth ? { marginInlineStart: depth * INDENT } : undefined}>
              {rounds.map((round, k) => (
                <RoundPart key={k} round={round} max={x.max} last={k === rounds.length - 1} {...own} />
              ))}
              {why && <span className="wk-note">{why}</span>}
            </li>
          );
        }
        if (!isTaskStep(step)) return <StepLine key={i} step={step} depth={depth} {...own} />;
        const { name, kind } = step.label?.params ?? {};
        return (
          <TaskLine
            key={i}
            name={typeof name === "string" ? name : text.message(step.label)}
            task={typeof kind === "string" ? kind : ""}
            look={lookOf(step, own.fire)}
            why={text.message(step.reason)}
            depth={depth}
          />
        );
      })}
    </ul>
  );
}

interface RoundProps extends Omit<Props, "items"> {
  round: Round;
  max: number;
  last: boolean;
}
/** Прошлый раунд — одной строкой с причиной, последний раскрыт. */
function RoundPart({ round, max, last, ...own }: RoundProps) {
  const t = useT();
  const lookText = useLookText();
  const [picked, setPicked] = useState<boolean | null>(null);
  const open = picked ?? last;
  const end = lastTask(round.items);
  const name = end?.label?.params["name"];
  return (
    <div className="wk-round">
      <button type="button" className="wk-round-h" aria-expanded={open} onClick={() => setPicked(!open)}>
        <Icon name={open ? "chevron-down" : "chevron-right"} />
        <b>{t("work.run.round", { n: round.n, max })}</b>
        {!open && end && typeof name === "string" && (
          <span className="sub">{t("work.run.roundEnd", { name, outcome: lookText(lookOf(end, own.fire)) })}</span>
        )}
      </button>
      {open && <TraceList items={round.items} {...own} />}
    </div>
  );
}
