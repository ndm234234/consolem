import type { RuleStep } from "../../core/api/gen/contract.schemas";
import { allSteps, branchesOf, isControl, type BranchKey } from "./model";
import { keepMark } from "./moves";
import { isJump, isLoop, isNotChosen, isTask, NOT_CHOSEN, OUTCOMES, withOutcome } from "./work/flow";

/** Место между шагами: список по его пути («» или «2.no.») и номер шага, перед которым место. */
export interface Slot {
  list: string;
  index: number;
}
/** Путь шага: «2.no.1» — как у fromRule.ts и у сервера */
export const pathOf = ({ list, index }: Slot) => `${list}${String(index)}`;

/** Сколько веток над списком: «2.no.» — одна */
export const depthOf = (list: string) => list.split(".").filter((x) => x !== "" && !/^\d+$/.test(x)).length;
/** Список лежит в повторе: в ветке «раунды кончились» повтора уже нет */
export const inLoop = (list: string) => list.split(".").includes("steps");
/** Список, в котором стоит шаг: «2.no.1» → «2.no.» */
export const listOf = (path: string) => path.slice(0, path.lastIndexOf(".") + 1);
export const slotOf = (path: string): Slot => ({ list: listOf(path), index: Number(path.slice(listOf(path).length)) });

/** Сколько уровней веток занимает сам шаг: без веток — 0. Исход «продолжить сценарий» — не уровень */
const heightOf = (s: RuleStep): number =>
  Math.max(
    0,
    ...branchesOf(s).map(([, list]) => (isTask(s) && !list.length ? 0 : 1 + Math.max(0, ...list.map(heightOf)))),
  );

function withBranch(s: RuleStep, key: BranchKey, list: RuleStep[]): RuleStep {
  const outcome = OUTCOMES.find((o) => o === key);
  if (isTask(s) && outcome) return withOutcome(s, outcome, settled(s.on?.[outcome] ?? [], list));
  if (isLoop(s) && key === "onExhausted") return { ...s, onExhausted: settled(s.onExhausted ?? [], list) ?? [] };
  return { ...s, [key]: list };
}
/**
 * Ветка исхода после правки. Пустая значит «продолжить сценарий», поэтому опустевшая — «не выбрано», а не пустая.
 * Убрали единственный переход — ветки больше нет, у исхода снова то, что без неё.
 */
function settled(was: readonly RuleStep[], list: RuleStep[]): RuleStep[] | undefined {
  const chosen = list.filter((x) => !isNotChosen(x));
  if (chosen.length || !was.length) return chosen;
  return was.length === 1 && was.every(isJump) ? undefined : [NOT_CHOSEN];
}
/** Список шагов: «» — самого правила, «2.no.» — ветки. */
export function listAt(steps: readonly RuleStep[], list: string): readonly RuleStep[] {
  if (!list) return steps;
  const [index = "", key, ...rest] = list.split(".");
  const step = steps[Number(index)];
  const branch = step && branchesOf(step).find(([k]) => k === key);
  return branch ? listAt(branch[1], rest.join(".")) : [];
}
/** Правка этого списка */
export function within(
  steps: readonly RuleStep[],
  list: string,
  change: (steps: readonly RuleStep[]) => RuleStep[],
): RuleStep[] {
  if (!list) return change(steps);
  const [index = "", key, ...rest] = list.split(".");
  const at = Number(index);
  const step = steps[at];
  const branch = step && branchesOf(step).find(([k]) => k === key);
  if (!step || !branch) return [...steps];
  return steps.with(at, keepMark(step, withBranch(step, branch[0], within(branch[1], rest.join("."), change))));
}

interface Change {
  /** Убрать шаг */
  drop?: string;
  /** Поставить шаги в это место */
  put?: { slot: Slot; steps: readonly RuleStep[] };
}
/** Дерево шагов с правкой. Все пути — до правки: перенос — это «убрать» и «поставить» сразу. */
export function edited(steps: readonly RuleStep[], change: Change, list = ""): RuleStep[] {
  const { drop, put } = change;
  const here = put?.slot.list === list ? put : undefined;
  const out: RuleStep[] = [];
  steps.forEach((step, i) => {
    const path = `${list}${String(i)}`;
    if (here?.slot.index === i) out.push(...here.steps);
    if (path === drop) return;
    out.push(
      branchesOf(step).reduce((s, [key, inner]) => {
        const next = edited(inner, change, `${path}.${key}.`);
        return next.length === inner.length && next.every((x, k) => x === inner[k])
          ? s
          : keepMark(s, withBranch(s, key, next));
      }, step),
    );
  });
  if (here && here.slot.index >= steps.length) out.push(...here.steps);
  return out;
}

export function stepAt(steps: readonly RuleStep[], path: string): RuleStep | undefined {
  const [index = "", key, ...rest] = path.split(".");
  const step = steps[Number(index)];
  if (!step || key === undefined) return step;
  const inner = branchesOf(step).find(([k]) => k === key)?.[1];
  return inner && stepAt(inner, rest.join("."));
}

/** Где шаг окажется после переноса: место убранного шага освободилось раньше по тому же списку. */
export function landed(from: string, slot: Slot): string {
  const parts = from.split(".");
  const index = Number(parts.pop());
  const list = parts.length ? `${parts.join(".")}.` : "";
  // Место в том же списке ниже шага
  if (list === slot.list) return pathOf({ list, index: slot.index > index ? slot.index - 1 : slot.index });
  // Место в ветке соседа, который стоит ниже: сосед поднялся на одну строку
  if (!slot.list.startsWith(list)) return pathOf(slot);
  const [head = "", ...tail] = slot.list.slice(list.length).split(".");
  return Number(head) > index
    ? `${list}${[String(Number(head) - 1), ...tail].join(".")}${String(slot.index)}`
    : pathOf(slot);
}

export type WhyNot = "same" | "inside" | "deep" | "jump" | "loop";
/** Почему шаг сюда не поставить; null — можно. */
export function whyNot(steps: readonly RuleStep[], from: string, slot: Slot, deepest: number): WhyNot | null {
  const step = stepAt(steps, from);
  if (!step) return "same";
  if (slot.list.startsWith(`${from}.`)) return "inside";
  const at = from.lastIndexOf(".") + 1;
  const index = Number(from.slice(at));
  if (slot.list === from.slice(0, at) && (slot.index === index || slot.index === index + 1)) return "same";
  const looped = inLoop(slot.list);
  if (!looped && isJump(step)) return "jump";
  if (looped && allSteps([step]).some(isLoop)) return "loop";
  return depthOf(slot.list) + heightOf(step) > deepest ? "deep" : null;
}

/** Проверки, в ветках которых лежит список: от них у шага свои подстановки */
export function checksAbove(steps: readonly RuleStep[], list: string): string[] {
  const parts = list.split(".").filter(Boolean);
  return parts.flatMap((_, i) => {
    const step = i % 2 === 0 ? stepAt(steps, parts.slice(0, i + 1).join(".")) : undefined;
    return step && isControl(step) && step.control === "check" ? [step.what] : [];
  });
}
