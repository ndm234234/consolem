import type {
  RuleLoop,
  RuleLoopJump,
  RuleRunWork,
  RuleRunWorkOn,
  RuleStep,
} from "../../../core/api/gen/contract.schemas";
import { allSteps, branchesOf, hasBranches, isControl } from "../model";

// ── Ход сценария (start: work, контракт 0.85.0): задания, действия, повтор. Чистые правки списка шагов ──

export type Outcome = keyof RuleRunWorkOn;
/** Исходы задания в том порядке, в котором их показывают */
export const OUTCOMES = ["ok", "rejected", "stagnation", "failed"] as const satisfies readonly Outcome[];
export const ROUNDS_MAX = 32;

export const isTask = (s: RuleStep): s is RuleRunWork => isControl(s) && s.control === "runWork";
export const isLoop = (s: RuleStep): s is RuleLoop => isControl(s) && s.control === "loop";
export const isJump = (s: RuleStep): s is RuleLoopJump =>
  isControl(s) && (s.control === "continue" || s.control === "break");

/**
 * Ветка, в которой ещё не выбрали, что выполнить. Пустой список значит «продолжить сценарий», а это — «не готово»:
 * задание без имени система не примет, и проверка не даст его применить.
 */
export const NOT_CHOSEN: RuleRunWork = { control: "runWork", kind: "" };
export const isNotChosen = (s: RuleStep) => isTask(s) && s.kind === "";
export const hasNotChosen = (steps: readonly RuleStep[]) => allSteps(steps).some(isNotChosen);

const inside = (s: RuleStep): RuleStep[] => branchesOf(s).flatMap(([, list]) => list);
/** Сколько заданий и действий пропадёт вместе с этими пунктами; повтор и переходы не в счёт */
export const worksIn = (steps: readonly RuleStep[]): number =>
  allSteps(steps).filter((s) => !isLoop(s) && !isJump(s) && !isNotChosen(s)).length;
export const worksUnder = (s: RuleStep): number => worksIn(inside(s));

/** Сколько уровней веток под пунктом */
const levelsOf = (s: RuleStep): number =>
  Math.max(0, ...branchesOf(s).map(([, list]) => (list.length ? 1 + Math.max(...list.map(levelsOf)) : 0)));
/** Можно ли повторять пункт: повтора в повторе нет, а ветки станут на уровень глубже */
export const canRepeat = (s: RuleStep, depth: number, deepest: number): boolean =>
  !isJump(s) && !allSteps([s]).some(isLoop) && depth + 1 + levelsOf(s) <= deepest;

/** Куда «В повтор» поставит пункт: в соседний повтор, а без соседнего — в новый */
export function loopBeside(steps: readonly RuleStep[], i: number): "above" | "below" | "new" {
  const [above, below] = [steps[i - 1], steps[i + 1]];
  return above && isLoop(above) ? "above" : below && isLoop(below) ? "below" : "new";
}
export const newLoop = (steps: RuleStep[] = []): RuleLoop => ({ control: "loop", maxRounds: 3, steps });
export function intoLoop(steps: readonly RuleStep[], i: number): RuleStep[] {
  const step = steps[i];
  if (!step) return [...steps];
  const beside = loopBeside(steps, i);
  const at = beside === "above" ? i - 1 : i + 1;
  const loop = steps[at];
  if (beside === "new" || !loop || !isLoop(loop)) return steps.with(i, newLoop([step]));
  const body = beside === "above" ? [...loop.steps, step] : [step, ...loop.steps];
  return steps.with(at, { ...loop, steps: body }).toSpliced(i, 1);
}
/**
 * Повтор, из которого нет выхода: раунды всегда кончатся, а ветки «раунды кончились» нет — каждый запуск закончится
 * сбоем, даже когда все задания удались. Пустой повтор ещё собирают
 */
export const isEndless = (s: RuleStep): boolean =>
  isLoop(s) &&
  s.steps.length > 0 &&
  !s.onExhausted &&
  !allSteps(s.steps).some((x) => isControl(x) && (x.control === "break" || x.control === "abort"));

/** Вне повтора раундов нет. Ветка из одного перехода пропадает: у исхода снова то, что без ветки */
export function withoutRounds(s: RuleStep): RuleStep {
  const clean = (list: readonly RuleStep[]) => list.filter((x) => !isJump(x)).map(withoutRounds);
  if (hasBranches(s)) return { ...s, yes: clean(s.yes ?? []), no: clean(s.no ?? []) };
  if (!isTask(s) || !s.on) return s;
  const { on: was, ...rest } = s;
  const on = pickOutcomes(was, (list) => (list.length && !clean(list).length ? undefined : clean(list)));
  return withOn(rest, on);
}
/** Пункт k повтора at — наружу: первый встаёт перед повтором, остальные — после. Последний забирает повтор с собой */
export function outOfLoop(steps: readonly RuleStep[], at: number, k: number): RuleStep[] {
  const loop = steps[at];
  const inner = loop && isLoop(loop) ? loop.steps[k] : undefined;
  if (!loop || !isLoop(loop) || !inner) return [...steps];
  const out = withoutRounds(inner);
  if (loop.steps.length === 1) return steps.with(at, out);
  const rest = { ...loop, steps: loop.steps.toSpliced(k, 1) };
  return steps.toSpliced(at, 1, ...(k ? [rest, out] : [out, rest]));
}

/** Веток не осталось — поля нет: пустое значит то же самое, а план показал бы правку */
const withOn = (s: RuleRunWork, on: RuleRunWorkOn): RuleRunWork => (Object.keys(on).length ? { ...s, on } : s);
/** Ветки исходов заново: undefined — ветки нет */
export function pickOutcomes(
  on: RuleRunWorkOn,
  make: (list: RuleStep[], outcome: Outcome) => RuleStep[] | undefined,
): RuleRunWorkOn {
  const next: RuleRunWorkOn = {};
  for (const o of OUTCOMES) {
    const list = on[o] && make(on[o], o);
    if (list) next[o] = list;
  }
  return next;
}
/** Ветка одного исхода; undefined — снять */
export function withOutcome(s: RuleRunWork, outcome: Outcome, list: RuleStep[] | undefined): RuleRunWork {
  const { on = {}, ...rest } = s;
  return withOn(rest, {
    ...pickOutcomes(on, (was, o) => (o === outcome ? undefined : was)),
    ...(list && { [outcome]: list }),
  });
}
/** Другое задание на том же месте: ветки остаются у исходов, которые у него есть. Параметры у каждого задания свои */
export function changeTask(s: RuleRunWork, next: RuleRunWork, outcomes: readonly Outcome[] = OUTCOMES) {
  // Срок от полей задания не зависит
  const kept = s.timeoutSec === undefined ? next : { ...next, timeoutSec: s.timeoutSec };
  if (!s.on) return { step: kept, lost: 0 };
  const on = pickOutcomes(s.on, (list, o) => (outcomes.includes(o) ? list : undefined));
  const gone = OUTCOMES.filter((o) => !outcomes.includes(o)).flatMap((o) => s.on?.[o] ?? []);
  return { step: withOn(kept, on), lost: worksIn(gone) };
}
