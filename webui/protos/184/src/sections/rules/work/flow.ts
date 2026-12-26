import type {
  RuleLoop,
  RuleLoopJump,
  RuleRunWork,
  RuleRunWorkOn,
  RuleStep,
} from "../../../core/api/gen/contract.schemas";
import { allSteps, branchesOf, hasBranches, isControl } from "../model";

// ── Ход сценария (start: work, контракт 0.85.0 + parallel / resumeFromStep / control: return) ──

export type Outcome = keyof RuleRunWorkOn;
/** Исходы задания в том порядке, в котором их показывают */
export const OUTCOMES = ["ok", "rejected", "stagnation", "failed"] as const satisfies readonly Outcome[];
export const ROUNDS_MAX = 32;
/** Целевое значение targetStep для возврата в самое начало сценария */
export const RETURN_START_TARGET = "start";
/** Идентификатор пункта выбора «В начало сценария» в выпадающем списке шагов */
export const RETURN_START_OPTION_ID = "g:__start__";

/** Универсальный примитив параллельного выполнения шагов сценария. */
export interface ParallelStep {
  control: "parallel";
  steps: RuleStep[];
}

/** Чистый шаг возврата управления к более раннему шагу (loop / runWork) или в начало сценария. */
export interface ReturnStep {
  control: "return";
  targetStep: string;
  maxReturns?: number;
  onMaxReturns?: RuleStep[];
}

/** Расширенные поля шага loop с опциональным stepId для прямого возврата. */
export interface ExtendedLoop extends RuleLoop {
  stepId?: string;
}

/** Расширенные поля шага runWork (до регенерации contract.schemas). */
export interface ExtendedRunWork extends RuleRunWork {
  stepId?: string;
  resumeFromStep?: string;
  returnToStep?: string;
  maxReturns?: number;
  onMaxReturns?: RuleStep[];
  /** Устаревшее поле уровня шага; новое значение хранится в params.ai_model */
  aiModel?: string;
}

export type ScenarioStep = RuleStep | ParallelStep | ReturnStep;
export type BranchLetterFn = (branch: "yes" | "no" | Outcome | "onExhausted" | "onMaxReturns") => string;

export const asRuleStep = (s: ParallelStep | ReturnStep | ExtendedRunWork | ExtendedLoop): RuleStep =>
  s as unknown as RuleStep;
export const asExtendedRunWork = (s: RuleRunWork): ExtendedRunWork => s;
export const asExtendedLoop = (s: RuleLoop): ExtendedLoop => s;

/** Целевой stepId продолжения чужой сессии (self-resume внутри цикла не считается чужим продолжением). */
export function externalResumeTarget(step: RuleRunWork): string | undefined {
  const ext = asExtendedRunWork(step);
  const rfs = ext.resumeFromStep?.trim();
  const sid = ext.stepId?.trim();
  if (!rfs || (sid && rfs === sid)) return undefined;
  return rfs;
}

/** Целевой stepId возврата к более раннему шагу сценария (с продолжением его сессии и повторным прохождением маршрута). */
export function externalReturnTarget(step: RuleRunWork): string | undefined {
  const ext = asExtendedRunWork(step);
  const rts = ext.returnToStep?.trim();
  const sid = ext.stepId?.trim();
  if (!rts || (sid && rts === sid)) return undefined;
  return rts;
}

/** Целевой stepId связанного шага (возврат или продолжение сессии), наследующего CLI-сессию и рабочую копию. */
export function externalLinkTarget(step: RuleRunWork): string | undefined {
  return externalReturnTarget(step) ?? externalResumeTarget(step);
}

export const isTask = (s: ScenarioStep): s is RuleRunWork =>
  "control" in s && (s as { control: string }).control === "runWork";
export const isLoop = (s: ScenarioStep): s is RuleLoop =>
  "control" in s && (s as { control: string }).control === "loop";
export const isParallel = (s: ScenarioStep): s is ParallelStep =>
  "control" in s && (s as { control: string }).control === "parallel";
export const asParallel = (s: ScenarioStep): ParallelStep | null => (isParallel(s) ? s : null);
export const isReturnStep = (s: ScenarioStep): s is ReturnStep =>
  "control" in s && (s as { control: string }).control === "return";
export const asReturnStep = (s: ScenarioStep): ReturnStep | null => (isReturnStep(s) ? s : null);
export const isJump = (s: ScenarioStep): s is RuleLoopJump =>
  "control" in s &&
  ((s as { control: string }).control === "continue" || (s as { control: string }).control === "break");

/**
 * Ветка, в которой ещё не выбрали, что выполнить. Пустой список значит «продолжить сценарий», а это — «не готово»:
 * задание без имени система не примет, и проверка не даст его применить.
 */
export const NOT_CHOSEN: RuleRunWork = { control: "runWork", kind: "" };
export const isNotChosen = (s: ScenarioStep) => isTask(s) && s.kind === "";
export const hasNotChosen = (steps: readonly RuleStep[]) => allSteps(steps).some(isNotChosen);

const inside = (s: ScenarioStep): RuleStep[] => {
  const parallel = asParallel(s);
  if (parallel) return parallel.steps;
  return branchesOf(s as RuleStep).flatMap(([, list]) => list);
};
/** Сколько заданий и действий пропадёт вместе с этими пунктами; повтор, параллельный блок и переходы не в счёт */
export const worksIn = (steps: readonly ScenarioStep[]): number =>
  allSteps(steps as readonly RuleStep[]).filter(
    (s) => !isLoop(s) && !isParallel(s) && !isJump(s) && !isReturnStep(s) && !isNotChosen(s),
  ).length;
export const worksUnder = (s: ScenarioStep): number => worksIn(inside(s));

/** Сколько уровней веток под пунктом */
const levelsOf = (s: ScenarioStep): number => {
  const parallel = asParallel(s);
  const branches: [string, RuleStep[]][] = parallel ? [["steps", parallel.steps]] : branchesOf(s as RuleStep);
  return Math.max(0, ...branches.map(([, list]) => (list.length ? 1 + Math.max(...list.map(levelsOf)) : 0)));
};
/** Можно ли повторять пункт: повтора в повторе нет, а ветки станут на уровень глубже */
export const canRepeat = (s: ScenarioStep, depth: number, deepest: number): boolean =>
  !isJump(s) && !isReturnStep(s) && !allSteps([s as RuleStep]).some(isLoop) && depth + 1 + levelsOf(s) <= deepest;

/** Куда «В повтор» поставит пункт: в соседний повтор, а без соседнего — в новый */
export function loopBeside(steps: readonly RuleStep[], i: number): "above" | "below" | "new" {
  const [above, below] = [steps[i - 1], steps[i + 1]];
  return above && isLoop(above) ? "above" : below && isLoop(below) ? "below" : "new";
}
export const newLoop = (steps: RuleStep[] = []): RuleLoop => ({ control: "loop", maxRounds: 3, steps });
export const newParallel = (steps: RuleStep[] = []): ParallelStep => ({ control: "parallel", steps });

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
  const parallel = asParallel(s);
  if (parallel) return asRuleStep({ control: "parallel", steps: clean(parallel.steps) });
  const ret = asReturnStep(s);
  if (ret) {
    if (!ret.onMaxReturns) return s;
    const cleanedMax = ret.onMaxReturns.length && !clean(ret.onMaxReturns).length ? undefined : clean(ret.onMaxReturns);
    const rest: ReturnStep = {
      control: "return",
      targetStep: ret.targetStep,
      ...(ret.maxReturns !== undefined ? { maxReturns: ret.maxReturns } : {}),
    };
    return asRuleStep(cleanedMax !== undefined ? { ...rest, onMaxReturns: cleanedMax } : rest);
  }
  if (hasBranches(s)) return { ...s, yes: clean(s.yes), no: clean(s.no) };
  if (!isTask(s)) return s;
  const ext = asExtendedRunWork(s);
  if (!s.on && !ext.onMaxReturns) return s;
  const { on: was, timeoutSec, onMaxReturns, ...rest } = ext;
  const on = was ? pickOutcomes(was, (list) => (list.length && !clean(list).length ? undefined : clean(list))) : {};
  const cleanedMax =
    onMaxReturns !== undefined
      ? onMaxReturns.length && !clean(onMaxReturns).length
        ? undefined
        : clean(onMaxReturns)
      : undefined;
  const base: ExtendedRunWork = {
    ...rest,
    ...(on.stagnation !== undefined && timeoutSec !== undefined ? { timeoutSec } : {}),
    ...(cleanedMax !== undefined ? { onMaxReturns: cleanedMax } : {}),
  };
  return withOn(base, on);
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
  const { on = {}, timeoutSec, ...rest } = s;
  const base: RuleRunWork =
    outcome === "stagnation" && list === undefined ? rest : timeoutSec !== undefined ? { ...rest, timeoutSec } : rest;
  return withOn(base, {
    ...pickOutcomes(on, (was, o) => (o === outcome ? undefined : was)),
    ...(list && { [outcome]: list }),
  });
}
/** Другое задание на том же месте: ветки остаются у исходов, которые у него есть. Параметры у каждого задания свои */
export function changeTask(s: RuleRunWork, next: RuleRunWork, outcomes: readonly Outcome[] = OUTCOMES) {
  // Срок и stepId от параметров задания не зависят; resumeFromStep и returnToStep задаются только новым выбором r:... / g:...
  const prev = asExtendedRunWork(s);
  const nextExt = asExtendedRunWork(next);
  const dropStagnationTimeout = s.on?.stagnation !== undefined && !outcomes.includes("stagnation");
  const isLinked = Boolean(nextExt.resumeFromStep || nextExt.returnToStep);
  const kept: ExtendedRunWork = {
    ...next,
    ...(s.timeoutSec !== undefined && !dropStagnationTimeout && { timeoutSec: s.timeoutSec }),
    ...(prev.stepId && { stepId: prev.stepId }),
    ...(prev.aiModel && !isLinked && { aiModel: prev.aiModel }),
  };
  let lostMaxReturns = 0;
  if (kept.returnToStep) {
    delete kept.resumeFromStep;
    if (prev.returnToStep) {
      if (kept.maxReturns === undefined && prev.maxReturns !== undefined) kept.maxReturns = prev.maxReturns;
      if (kept.onMaxReturns === undefined && prev.onMaxReturns !== undefined) kept.onMaxReturns = prev.onMaxReturns;
    }
  } else {
    if (kept.resumeFromStep) delete kept.returnToStep;
    delete kept.maxReturns;
    delete kept.onMaxReturns;
    if (prev.onMaxReturns?.length) lostMaxReturns = worksIn(prev.onMaxReturns);
  }
  if (!s.on) return { step: kept, lost: lostMaxReturns };
  const on = pickOutcomes(s.on, (list, o) => (outcomes.includes(o) ? list : undefined));
  const gone = OUTCOMES.filter((o) => !outcomes.includes(o)).flatMap((o) => s.on?.[o] ?? []);
  return { step: withOn(kept, on), lost: worksIn(gone) + lostMaxReturns };
}

// ── Индекс шагов сценария для ссылок resumeFromStep / control: return и атомарного присвоения stepId ──

export interface PriorStepOption {
  /** Стабильный идентификатор целевого шага (существующий stepId или сгенерированный step-1) */
  stepId: string;
  /** Уже записан ли stepId в JSON целевого шага */
  hasStepId: boolean;
  /** Ссылка на целевой шаг в дереве сценария */
  targetStep: RuleRunWork;
  /** Подпись для списка: «1. Написание ADR» */
  label: string;
  /** Номер шага: «1», «2.1» */
  num: string;
}

export interface IndexedRunWork extends PriorStepOption {
  /** Ближайший родительский parallel-блок: его ветки идут одновременно и не могут продолжать друг друга */
  parallelAncestor: RuleStep | null;
}

export interface ReturnTargetOption {
  /** Значение targetStep ("start" или stepId целевого loop / runWork) */
  targetStep: string;
  /** Уже записан ли stepId в JSON целевого шага (для isStart всегда true) */
  hasStepId: boolean;
  /** Ссылка на целевой шаг в дереве (loop или runWork); null для "start" */
  targetNode: RuleLoop | RuleRunWork | null;
  /** Подпись для списка: «В начало сценария», «1. Повторять до 3 раундов», «1.1. Суд и мутационный gate» */
  label: string;
  /** Номер шага: «», «1», «1.1» */
  num: string;
  /** Возврат в самое начало сценария */
  isStart?: boolean;
}

export interface IndexedReturnTarget extends ReturnTargetOption {
  /** Ближайший родительский parallel-блок: его ветки идут одновременно */
  parallelAncestor: RuleStep | null;
}

function collectUsedStepIds(rootSteps: readonly RuleStep[]): Set<string> {
  const usedIds = new Set<string>([RETURN_START_TARGET]);
  for (const s of allSteps(rootSteps)) {
    if (isTask(s)) {
      const id = asExtendedRunWork(s).stepId?.trim();
      if (id) usedIds.add(id);
    } else if (isLoop(s)) {
      const id = asExtendedLoop(s).stepId?.trim();
      if (id) usedIds.add(id);
    }
  }
  return usedIds;
}

function makeUniqueStepId(num: string, used: Set<string>, kind: "step" | "loop" = "step"): string {
  const slug = num.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "1";
  const base = `${kind}-${slug}`;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  const candidate = `${base}-${n}`;
  used.add(candidate);
  return candidate;
}

/** Проходит всё дерево шагов сценария по порядку и строит индекс всех runWork-шагов. */
export function collectRunWorkIndex(
  rootSteps: readonly RuleStep[],
  nameOf: (step: RuleRunWork) => string,
  branchLetter: BranchLetterFn,
): IndexedRunWork[] {
  const usedIds = collectUsedStepIds(rootSteps);
  const out: IndexedRunWork[] = [];
  const walk = (list: readonly RuleStep[], prefix: string, parallelAncestor: RuleStep | null) => {
    list.forEach((step, i) => {
      const num = `${prefix}${i + 1}`;
      if (isTask(step)) {
        if (!isNotChosen(step)) {
          const existingId = asExtendedRunWork(step).stepId?.trim();
          const stepId = existingId || makeUniqueStepId(num, usedIds, "step");
          const name = nameOf(step) || step.kind;
          out.push({
            stepId,
            hasStepId: Boolean(existingId),
            targetStep: step,
            label: `${num}. ${name}`,
            num,
            parallelAncestor,
          });
        }
        for (const o of OUTCOMES) {
          const branch = step.on?.[o];
          if (branch?.length) walk(branch, `${num}${branchLetter(o)}.`, parallelAncestor);
        }
        const onMax = asExtendedRunWork(step).onMaxReturns;
        if (onMax?.length) walk(onMax, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
        return;
      }
      const ret = asReturnStep(step);
      if (ret) {
        if (ret.onMaxReturns?.length)
          walk(ret.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
        return;
      }
      const parallel = asParallel(step);
      if (parallel) {
        walk(parallel.steps, `${num}.`, step);
        return;
      }
      if (isLoop(step)) {
        walk(step.steps, `${num}.`, parallelAncestor);
        if (step.onExhausted?.length) walk(step.onExhausted, `${num}${branchLetter("onExhausted")}.`, parallelAncestor);
        return;
      }
      if (hasBranches(step)) {
        walk(step.yes, `${num}${branchLetter("yes")}.`, parallelAncestor);
        walk(step.no, `${num}${branchLetter("no")}.`, parallelAncestor);
      }
    });
  };
  walk(rootSteps, "", null);
  return out;
}

/** Все более ранние шаги runWork, чью сессию может продолжить указанный шаг. */
export function priorStepsFor(index: readonly IndexedRunWork[], current: RuleRunWork): PriorStepOption[] {
  const pos = index.findIndex((item) => item.targetStep === current);
  if (pos <= 0) return [];
  const self = index[pos];
  if (!self) return [];
  return index
    .slice(0, pos)
    .filter((item) => item.parallelAncestor === null || item.parallelAncestor !== self.parallelAncestor)
    .map(({ stepId, hasStepId, targetStep, label, num }) => ({ stepId, hasStepId, targetStep, label, num }));
}

/**
 * Все более ранние шаги runWork перед позицией (targetPrefix, targetIndex) в дереве сценария,
 * включая позицию вставки в конец списка (targetIndex === list.length).
 * Исключает параллельных соседей внутри одного и того же parallel-блока.
 */
export function priorStepsAt(
  rootSteps: readonly RuleStep[],
  index: readonly IndexedRunWork[],
  targetPrefix: string,
  targetIndex: number,
  branchLetter: BranchLetterFn,
): PriorStepOption[] {
  const byStep = new Map<RuleStep, IndexedRunWork>();
  for (const item of index) byStep.set(item.targetStep, item);
  const seen: IndexedRunWork[] = [];

  const capture = (parallelAncestor: RuleStep | null): PriorStepOption[] =>
    seen
      .filter((item) => item.parallelAncestor === null || item.parallelAncestor !== parallelAncestor)
      .map(({ stepId, hasStepId, targetStep, label, num }) => ({ stepId, hasStepId, targetStep, label, num }));

  const walk = (
    list: readonly RuleStep[],
    prefix: string,
    parallelAncestor: RuleStep | null,
  ): PriorStepOption[] | null => {
    const visible = list.filter((s) => !isNotChosen(s));
    if (prefix === targetPrefix && targetIndex <= 0) return capture(parallelAncestor);
    let visibleIdx = 0;
    for (let i = 0; i < list.length; i += 1) {
      const step = list[i];
      if (!step) continue;
      if (!isNotChosen(step)) {
        if (prefix === targetPrefix && visibleIdx === targetIndex) return capture(parallelAncestor);
        visibleIdx += 1;
      }
      const num = `${prefix}${i + 1}`;
      if (isTask(step)) {
        const entry = byStep.get(step);
        if (entry) seen.push(entry);
        for (const o of OUTCOMES) {
          const branch = step.on?.[o];
          if (branch !== undefined) {
            const hit = walk(branch, `${num}${branchLetter(o)}.`, parallelAncestor);
            if (hit !== null) return hit;
          }
        }
        const onMax = asExtendedRunWork(step).onMaxReturns;
        if (onMax !== undefined) {
          const hitMax = walk(onMax, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
          if (hitMax !== null) return hitMax;
        }
        continue;
      }
      const ret = asReturnStep(step);
      if (ret) {
        if (ret.onMaxReturns !== undefined) {
          const hitMax = walk(ret.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
          if (hitMax !== null) return hitMax;
        }
        continue;
      }
      const parallel = asParallel(step);
      if (parallel) {
        const hit = walk(parallel.steps, `${num}.`, step);
        if (hit !== null) return hit;
        continue;
      }
      if (isLoop(step)) {
        const hitSteps = walk(step.steps, `${num}.`, parallelAncestor);
        if (hitSteps !== null) return hitSteps;
        if (step.onExhausted !== undefined) {
          const hitEx = walk(step.onExhausted, `${num}${branchLetter("onExhausted")}.`, parallelAncestor);
          if (hitEx !== null) return hitEx;
        }
        continue;
      }
      if (hasBranches(step)) {
        const hitYes = walk(step.yes, `${num}${branchLetter("yes")}.`, parallelAncestor);
        if (hitYes !== null) return hitYes;
        const hitNo = walk(step.no, `${num}${branchLetter("no")}.`, parallelAncestor);
        if (hitNo !== null) return hitNo;
      }
    }
    if (prefix === targetPrefix && targetIndex >= visible.length) return capture(parallelAncestor);
    return null;
  };

  return walk(rootSteps, "", null) ?? [];
}

/** Проходит всё дерево сценария и строит индекс целей возврата (loop и runWork). */
export function collectReturnTargets(
  rootSteps: readonly RuleStep[],
  nameOf: (step: RuleRunWork) => string,
  loopLabelOf: (loop: RuleLoop) => string,
  branchLetter: BranchLetterFn,
): IndexedReturnTarget[] {
  const usedIds = collectUsedStepIds(rootSteps);
  const out: IndexedReturnTarget[] = [];
  const walk = (list: readonly RuleStep[], prefix: string, parallelAncestor: RuleStep | null) => {
    list.forEach((step, i) => {
      const num = `${prefix}${i + 1}`;
      if (isTask(step)) {
        if (!isNotChosen(step)) {
          const existingId = asExtendedRunWork(step).stepId?.trim();
          const targetStep = existingId || makeUniqueStepId(num, usedIds, "step");
          const name = nameOf(step) || step.kind;
          out.push({
            targetStep,
            hasStepId: Boolean(existingId),
            targetNode: step,
            label: `${num}. ${name}`,
            num,
            parallelAncestor,
          });
        }
        for (const o of OUTCOMES) {
          const branch = step.on?.[o];
          if (branch?.length) walk(branch, `${num}${branchLetter(o)}.`, parallelAncestor);
        }
        const onMax = asExtendedRunWork(step).onMaxReturns;
        if (onMax?.length) walk(onMax, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
        return;
      }
      const ret = asReturnStep(step);
      if (ret) {
        if (ret.onMaxReturns?.length)
          walk(ret.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
        return;
      }
      const parallel = asParallel(step);
      if (parallel) {
        walk(parallel.steps, `${num}.`, step);
        return;
      }
      if (isLoop(step)) {
        const existingId = asExtendedLoop(step).stepId?.trim();
        const targetStep = existingId || makeUniqueStepId(num, usedIds, "loop");
        out.push({
          targetStep,
          hasStepId: Boolean(existingId),
          targetNode: step,
          label: `${num}. ${loopLabelOf(step)}`,
          num,
          parallelAncestor,
        });
        walk(step.steps, `${num}.`, parallelAncestor);
        if (step.onExhausted?.length) walk(step.onExhausted, `${num}${branchLetter("onExhausted")}.`, parallelAncestor);
        return;
      }
      if (hasBranches(step)) {
        walk(step.yes, `${num}${branchLetter("yes")}.`, parallelAncestor);
        walk(step.no, `${num}${branchLetter("no")}.`, parallelAncestor);
      }
    });
  };
  walk(rootSteps, "", null);
  return out;
}

/**
 * Все допустимые цели возврата (control: "return") в позиции (targetPrefix, targetIndex).
 * Первой всегда идёт цель «В начало сценария» ("start"), кроме самого первого корневого шага (prefix === "" && index === 0).
 * Включает предшествующие loop-блоки (в т.ч. родительский цикл внутри onExhausted) и runWork-шаги.
 */
export function priorReturnTargetsAt(
  rootSteps: readonly RuleStep[],
  index: readonly IndexedReturnTarget[],
  targetPrefix: string,
  targetIndex: number,
  branchLetter: BranchLetterFn,
  startLabel: string,
): ReturnTargetOption[] {
  if (targetPrefix === "" && targetIndex <= 0) return [];
  const byNode = new Map<RuleStep, IndexedReturnTarget>();
  for (const item of index) {
    if (item.targetNode) byNode.set(item.targetNode, item);
  }
  const seen: IndexedReturnTarget[] = [];

  const capture = (parallelAncestor: RuleStep | null): ReturnTargetOption[] => {
    const startOpt: ReturnTargetOption = {
      targetStep: RETURN_START_TARGET,
      hasStepId: true,
      targetNode: null,
      label: startLabel,
      num: "",
      isStart: true,
    };
    const priors = seen
      .filter((item) => item.parallelAncestor === null || item.parallelAncestor !== parallelAncestor)
      .map(({ targetStep, hasStepId, targetNode, label, num }) => ({
        targetStep,
        hasStepId,
        targetNode,
        label,
        num,
      }));
    return [startOpt, ...priors];
  };

  const walk = (
    list: readonly RuleStep[],
    prefix: string,
    parallelAncestor: RuleStep | null,
  ): ReturnTargetOption[] | null => {
    const visible = list.filter((s) => !isNotChosen(s));
    if (prefix === targetPrefix && targetIndex <= 0) return capture(parallelAncestor);
    let visibleIdx = 0;
    for (let i = 0; i < list.length; i += 1) {
      const step = list[i];
      if (!step) continue;
      if (!isNotChosen(step)) {
        if (prefix === targetPrefix && visibleIdx === targetIndex) return capture(parallelAncestor);
        visibleIdx += 1;
      }
      const num = `${prefix}${i + 1}`;
      if (isTask(step)) {
        const entry = byNode.get(step);
        if (entry) seen.push(entry);
        for (const o of OUTCOMES) {
          const branch = step.on?.[o];
          if (branch !== undefined) {
            const hit = walk(branch, `${num}${branchLetter(o)}.`, parallelAncestor);
            if (hit !== null) return hit;
          }
        }
        const onMax = asExtendedRunWork(step).onMaxReturns;
        if (onMax !== undefined) {
          const hitMax = walk(onMax, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
          if (hitMax !== null) return hitMax;
        }
        continue;
      }
      const ret = asReturnStep(step);
      if (ret) {
        if (ret.onMaxReturns !== undefined) {
          const hitMax = walk(ret.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`, parallelAncestor);
          if (hitMax !== null) return hitMax;
        }
        continue;
      }
      const parallel = asParallel(step);
      if (parallel) {
        const hit = walk(parallel.steps, `${num}.`, step);
        if (hit !== null) return hit;
        continue;
      }
      if (isLoop(step)) {
        const entry = byNode.get(step);
        if (entry) seen.push(entry);
        const hitSteps = walk(step.steps, `${num}.`, parallelAncestor);
        if (hitSteps !== null) return hitSteps;
        if (step.onExhausted !== undefined) {
          const hitEx = walk(step.onExhausted, `${num}${branchLetter("onExhausted")}.`, parallelAncestor);
          if (hitEx !== null) return hitEx;
        }
        continue;
      }
      if (hasBranches(step)) {
        const hitYes = walk(step.yes, `${num}${branchLetter("yes")}.`, parallelAncestor);
        if (hitYes !== null) return hitYes;
        const hitNo = walk(step.no, `${num}${branchLetter("no")}.`, parallelAncestor);
        if (hitNo !== null) return hitNo;
      }
    }
    if (prefix === targetPrefix && targetIndex >= visible.length) return capture(parallelAncestor);
    return null;
  };

  return walk(rootSteps, "", null) ?? [];
}

export function findStepById(index: readonly IndexedRunWork[], stepId: string): IndexedRunWork | undefined {
  return index.find((item) => item.stepId === stepId);
}

export function findReturnTargetById(
  index: readonly IndexedReturnTarget[],
  targetStep: string,
): IndexedReturnTarget | undefined {
  return index.find((item) => item.targetStep === targetStep);
}

export type StepLinkMode = "resume" | "return";

/** Создаёт чистый управляющий шаг возврата control: "return" (сохраняя maxReturns и onMaxReturns при смене цели). */
export function makePureReturnStep(targetStep: string, previous?: RuleStep): RuleStep {
  let prevMaxReturns: number | undefined;
  let prevOnMaxReturns: RuleStep[] | undefined;
  if (previous) {
    const prevRet = asReturnStep(previous);
    if (prevRet) {
      prevMaxReturns = prevRet.maxReturns;
      prevOnMaxReturns = prevRet.onMaxReturns;
    } else if (isTask(previous) && externalReturnTarget(previous)) {
      const ext = asExtendedRunWork(previous);
      prevMaxReturns = ext.maxReturns;
      prevOnMaxReturns = ext.onMaxReturns;
    }
  }
  const step: ReturnStep = {
    control: "return",
    targetStep,
    maxReturns: prevMaxReturns ?? 3,
    ...(prevOnMaxReturns !== undefined ? { onMaxReturns: prevOnMaxReturns } : {}),
  };
  return asRuleStep(step);
}

function makeLinkedStep(mode: StepLinkMode, chosen: PriorStepOption, previous?: RuleStep): RuleRunWork {
  const prevPrompt =
    previous && isTask(previous) && typeof previous.params?.["prompt"] === "string" && previous.params["prompt"] !== ""
      ? previous.params["prompt"]
      : undefined;
  const prevMaxReturns =
    mode === "return" && previous && isTask(previous) && externalReturnTarget(previous)
      ? asExtendedRunWork(previous).maxReturns
      : undefined;
  const step: ExtendedRunWork = {
    control: "runWork",
    kind: chosen.targetStep.kind,
    ...(mode === "return"
      ? { returnToStep: chosen.stepId, maxReturns: prevMaxReturns ?? 3 }
      : { resumeFromStep: chosen.stepId }),
    ...(prevPrompt !== undefined ? { params: { prompt: prevPrompt } } : {}),
  };
  return step;
}

/** Создаёт шаг runWork, продолжающий сессию целевого шага (при замене сохраняет params.prompt). */
export function makeResumeStep(chosen: PriorStepOption, previous?: RuleStep): RuleRunWork {
  return makeLinkedStep("resume", chosen, previous);
}

/** Создаёт шаг runWork, возвращающий выполнение к целевому шагу (обратная совместимость; для новых шагов используется makePureReturnStep). */
export function makeReturnStep(chosen: PriorStepOption, previous?: RuleStep): RuleRunWork {
  return makeLinkedStep("return", chosen, previous);
}

/** Заменяет указанные ссылки шагов по всему дереву сценария за один иммутабельный проход. */
export function updateTreeSteps(steps: readonly RuleStep[], replacements: ReadonlyMap<RuleStep, RuleStep>): RuleStep[] {
  const visit = (step: RuleStep): RuleStep => {
    const replaced = replacements.get(step) ?? step;
    const parallel = asParallel(replaced);
    if (parallel) {
      const inner = parallel.steps.map(visit);
      return inner.some((x, idx) => x !== parallel.steps[idx])
        ? asRuleStep({ control: "parallel", steps: inner })
        : replaced;
    }
    const ret = asReturnStep(replaced);
    if (ret) {
      if (ret.onMaxReturns) {
        const updatedMax = ret.onMaxReturns.map(visit);
        if (updatedMax.some((x, idx) => x !== ret.onMaxReturns?.[idx])) {
          return asRuleStep({ ...ret, onMaxReturns: updatedMax });
        }
      }
      return replaced;
    }
    if (isLoop(replaced)) {
      const inner = replaced.steps.map(visit);
      const ex = replaced.onExhausted?.map(visit);
      const changed =
        inner.some((x, idx) => x !== replaced.steps[idx]) ||
        (ex !== undefined &&
          replaced.onExhausted !== undefined &&
          ex.some((x, idx) => x !== replaced.onExhausted?.[idx]));
      if (!changed) return replaced;
      return ex !== undefined ? { ...replaced, steps: inner, onExhausted: ex } : { ...replaced, steps: inner };
    }
    if (hasBranches(replaced)) {
      const yes = replaced.yes.map(visit);
      const no = replaced.no.map(visit);
      const changed = yes.some((x, idx) => x !== replaced.yes[idx]) || no.some((x, idx) => x !== replaced.no[idx]);
      return changed ? { ...replaced, yes, no } : replaced;
    }
    if (isTask(replaced)) {
      const ext = asExtendedRunWork(replaced);
      let nextStep: ExtendedRunWork = ext;
      let changed = false;
      if (ext.on) {
        const nextOn = pickOutcomes(ext.on, (list) => {
          const updated = list.map(visit);
          return updated.some((x, idx) => x !== list[idx]) ? updated : list;
        });
        if (OUTCOMES.some((o) => nextOn[o] !== ext.on?.[o])) {
          nextStep = withOn(nextStep, nextOn);
          changed = true;
        }
      }
      if (ext.onMaxReturns) {
        const updatedMax = ext.onMaxReturns.map(visit);
        if (updatedMax.some((x, idx) => x !== ext.onMaxReturns?.[idx])) {
          nextStep = { ...nextStep, onMaxReturns: updatedMax };
          changed = true;
        }
      }
      return changed ? nextStep : replaced;
    }
    return replaced;
  };
  return steps.map(visit);
}

/**
 * Заменяет существующий шаг на шаг продолжения сессии и при необходимости атомарно
 * материализует stepId на выбранном раннем шаге.
 */
export function replaceStepWithResume(
  rootSteps: readonly RuleStep[],
  currentStep: RuleStep,
  chosen: PriorStepOption,
  nextStep: RuleRunWork,
): RuleStep[] {
  const replacements = new Map<RuleStep, RuleStep>();
  replacements.set(currentStep, nextStep);
  if (!chosen.hasStepId) {
    const nextTarget: ExtendedRunWork = {
      ...asExtendedRunWork(chosen.targetStep),
      stepId: chosen.stepId,
    };
    replacements.set(chosen.targetStep, nextTarget);
  }
  return updateTreeSteps(rootSteps, replacements);
}

/**
 * Заменяет существующий шаг на шаг возврата (legacy runWork.returnToStep) и при необходимости атомарно
 * материализует stepId на выбранном раннем шаге.
 */
export function replaceStepWithReturn(
  rootSteps: readonly RuleStep[],
  currentStep: RuleStep,
  chosen: PriorStepOption,
  nextStep: RuleRunWork,
): RuleStep[] {
  const extNext = asExtendedRunWork(nextStep);
  const withLimit: ExtendedRunWork = extNext.maxReturns === undefined ? { ...extNext, maxReturns: 3 } : extNext;
  return replaceStepWithResume(rootSteps, currentStep, chosen, withLimit);
}

/**
 * Заменяет существующий шаг на чистый шаг возврата control: "return" и при необходимости атомарно
 * материализует stepId на выбранном раннем шаге (loop или runWork).
 */
export function replaceStepWithPureReturn(
  rootSteps: readonly RuleStep[],
  currentStep: RuleStep,
  chosen: ReturnTargetOption,
  nextStep?: RuleStep,
): RuleStep[] {
  const made = nextStep ?? makePureReturnStep(chosen.targetStep, currentStep);
  const replacements = new Map<RuleStep, RuleStep>();
  replacements.set(currentStep, made);
  if (!chosen.hasStepId && chosen.targetNode) {
    const nextTarget: RuleStep = isLoop(chosen.targetNode)
      ? asRuleStep({ ...asExtendedLoop(chosen.targetNode), stepId: chosen.targetStep })
      : { ...asExtendedRunWork(chosen.targetNode), stepId: chosen.targetStep };
    replacements.set(chosen.targetNode, nextTarget);
  }
  return updateTreeSteps(rootSteps, replacements);
}

function appendStepToTree(
  rootSteps: readonly RuleStep[],
  targetPrefix: string,
  added: RuleStep,
  materialize: { node: RuleLoop | RuleRunWork; stepId: string } | null,
  branchLetter: BranchLetterFn,
): RuleStep[] {
  const walkList = (list: readonly RuleStep[], prefix: string): RuleStep[] => {
    const mapped = list.map((raw, i) => {
      const num = `${prefix}${i + 1}`;
      let step: RuleStep = raw;
      if (materialize && step === materialize.node) {
        step = isLoop(materialize.node)
          ? asRuleStep({ ...asExtendedLoop(materialize.node), stepId: materialize.stepId })
          : { ...asExtendedRunWork(materialize.node), stepId: materialize.stepId };
      }
      const parallel = asParallel(step);
      if (parallel) {
        const inner = walkList(parallel.steps, `${num}.`);
        if (inner !== parallel.steps) {
          return asRuleStep({ control: "parallel", steps: inner });
        }
        return step;
      }
      const ret = asReturnStep(step);
      if (ret) {
        if (ret.onMaxReturns) {
          const nextMax = walkList(ret.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`);
          if (nextMax !== ret.onMaxReturns) {
            return asRuleStep({ ...ret, onMaxReturns: nextMax });
          }
        }
        return step;
      }
      if (isLoop(step)) {
        const inner = walkList(step.steps, `${num}.`);
        const ex = step.onExhausted ? walkList(step.onExhausted, `${num}${branchLetter("onExhausted")}.`) : undefined;
        if (inner !== step.steps || ex !== step.onExhausted) {
          return ex !== undefined ? { ...step, steps: inner, onExhausted: ex } : { ...step, steps: inner };
        }
        return step;
      }
      if (hasBranches(step)) {
        const yes = walkList(step.yes, `${num}${branchLetter("yes")}.`);
        const no = walkList(step.no, `${num}${branchLetter("no")}.`);
        if (yes !== step.yes || no !== step.no) {
          return { ...step, yes, no };
        }
        return step;
      }
      if (isTask(step)) {
        const ext = asExtendedRunWork(step);
        let nextStep: ExtendedRunWork = ext;
        let changed = false;
        if (ext.on) {
          const nextOn = pickOutcomes(ext.on, (branch, o) => walkList(branch, `${num}${branchLetter(o)}.`));
          if (OUTCOMES.some((o) => nextOn[o] !== ext.on?.[o])) {
            nextStep = withOn(nextStep, nextOn);
            changed = true;
          }
        }
        if (ext.onMaxReturns) {
          const nextMax = walkList(ext.onMaxReturns, `${num}${branchLetter("onMaxReturns")}.`);
          if (nextMax !== ext.onMaxReturns) {
            nextStep = { ...nextStep, onMaxReturns: nextMax };
            changed = true;
          }
        }
        return changed ? nextStep : step;
      }
      return step;
    });

    if (prefix === targetPrefix) {
      const clean = mapped.filter((s) => !isNotChosen(s));
      return [...clean, added];
    }
    return mapped.some((x, idx) => x !== list[idx]) ? mapped : (list as RuleStep[]);
  };

  return walkList(rootSteps, "");
}

function appendLinkedStep(
  mode: StepLinkMode,
  rootSteps: readonly RuleStep[],
  targetPrefix: string,
  chosen: PriorStepOption,
  branchLetter: BranchLetterFn,
): { steps: RuleStep[]; added: RuleRunWork } {
  const added = makeLinkedStep(mode, chosen);
  const materialize = !chosen.hasStepId ? { node: chosen.targetStep, stepId: chosen.stepId } : null;
  return { steps: appendStepToTree(rootSteps, targetPrefix, added, materialize, branchLetter), added };
}

/**
 * Добавляет новый шаг продолжения сессии в список с префиксом targetPrefix и при необходимости
 * атомарно материализует stepId на целевом раннем шаге.
 */
export function appendResumeStep(
  rootSteps: readonly RuleStep[],
  targetPrefix: string,
  chosen: PriorStepOption,
  branchLetter: BranchLetterFn,
): { steps: RuleStep[]; added: RuleRunWork } {
  return appendLinkedStep("resume", rootSteps, targetPrefix, chosen, branchLetter);
}

/**
 * Добавляет новый шаг возврата (legacy runWork.returnToStep) в список с префиксом targetPrefix и при необходимости
 * атомарно материализует stepId на целевом раннем шаге.
 */
export function appendReturnStep(
  rootSteps: readonly RuleStep[],
  targetPrefix: string,
  chosen: PriorStepOption,
  branchLetter: BranchLetterFn,
): { steps: RuleStep[]; added: RuleRunWork } {
  return appendLinkedStep("return", rootSteps, targetPrefix, chosen, branchLetter);
}

/**
 * Добавляет новый чистый шаг возврата control: "return" в список с префиксом targetPrefix
 * и при необходимости атомарно материализует stepId на целевом раннем шаге (loop или runWork).
 */
export function appendPureReturnStep(
  rootSteps: readonly RuleStep[],
  targetPrefix: string,
  chosen: ReturnTargetOption,
  branchLetter: BranchLetterFn,
): { steps: RuleStep[]; added: RuleStep } {
  const added = makePureReturnStep(chosen.targetStep);
  const materialize =
    !chosen.hasStepId && chosen.targetNode ? { node: chosen.targetNode, stepId: chosen.targetStep } : null;
  return { steps: appendStepToTree(rootSteps, targetPrefix, added, materialize, branchLetter), added };
}
