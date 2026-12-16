import type {
  Reference,
  RuleFire,
  RuleFireStepsItem,
  RuleMessage,
  RuleStart,
  Unit,
} from "../../../core/api/gen/contract.schemas";
import { OUTCOMES, type Outcome } from "./flow";

/** Может ли правило с таким запуском запустить задание: reference.ruleControls[].starts. Сценарию starts не нужен. */
export const runsTasks = (reference: Pick<Reference, "ruleControls"> | undefined, start: RuleStart): boolean =>
  reference?.ruleControls.some((c) => c.control === "runWork" && (start === "work" || !!c.starts?.includes(start))) ??
  false;

// ── Запуски сценария: корневая работа (core.work/1) и ход её запуска (RuleFire) ──

export type RunState = "wait" | "now" | "ok" | "failed" | "cancelled";
export interface Run {
  /** uid корневой работы; у пробного запуска — id записи */
  id: string;
  /** null — работы на сервере нет: её удалили или это пробный запуск */
  unit: Unit | null;
  /** null — хода нет: запуск ждёт или система его больше не хранит */
  fire: RuleFire | null;
  state: RunState;
}

type Step = RuleFireStepsItem;
/** Состояние работы: система сообщает его сама (status.observed). */
export function workOf({ status }: Pick<Unit, "status">) {
  const { state, outcome, reason } = status?.observed ?? {};
  return {
    state,
    outcome: OUTCOMES.find((x) => x === outcome) ?? null,
    reason: (reason ?? null) as RuleMessage | null,
  };
}
export function stateOf(unit: Pick<Unit, "status">): RunState {
  const { state, outcome } = workOf(unit);
  if (state === "running") return "now";
  if (state === "cancelled") return "cancelled";
  if (state === "done") return outcome === "ok" ? "ok" : "failed";
  return "wait";
}
function fireState({ result }: RuleFire): RunState {
  if (result === "waiting") return "now";
  if (result === "cancelled") return "cancelled";
  return result === "fail" || result === "skip" ? "failed" : "ok";
}
/** Запуски: ждущие, идущие, законченные; новые выше. Время знает только ход: без него — в конце своей части. */
export function runsOf(units: readonly Unit[], fires: readonly RuleFire[]): Run[] {
  // Повтор отказавших действий — свой запуск, хотя работа у него может быть та же
  const workId = (f: RuleFire) => (f.by === "work" ? f.workId : undefined);
  const byWork = new Map(
    fires.flatMap((f) => {
      const id = workId(f);
      return id === undefined ? [] : [[id, f] as const];
    }),
  );
  const roots = units.filter((u) => u.parentId === null);
  const known = new Set(roots.map((u) => u.uid));
  const runs: Run[] = [
    ...roots.map((unit) => {
      const fire = byWork.get(unit.uid) ?? null;
      const state = stateOf(unit);
      // Ход уже идёт, а новое состояние работы ещё не пришло. «Только журнал» работу не ведёт: она и правда ждёт
      const started = state === "wait" && fire?.result === "waiting" && !fire.logOnly;
      return { id: unit.uid, unit, fire, state: started ? ("now" as const) : state };
    }),
    ...fires
      .filter((f) => !known.has(workId(f) ?? ""))
      .map((fire) => ({ id: workId(fire) ?? fire.id, unit: null, fire, state: fireState(fire) })),
  ];
  const rank = (r: Run) => (r.state === "wait" ? 0 : r.state === "now" ? 1 : 2);
  return runs.toSorted((a, b) => rank(a) - rank(b) || (b.fire?.at ?? "").localeCompare(a.fire?.at ?? ""));
}
/** Задание, которое система выполняет сейчас. */
export const waitingOf = (fire: RuleFire | null): Step | undefined =>
  fire?.steps.find((s) => s.state === "waiting" && isTaskStep(s));

export const isTaskStep = (s: Step) => s.label?.code === "ctl.runWork";
/** Чем кончилось задание; null — ещё идёт или его отменили вместе с запуском. */
export function outcomeOf({ note }: Step): Outcome | null {
  const outcome = note?.code === "runWork.outcome" ? note.params["outcome"] : undefined;
  return OUTCOMES.find((x) => x === outcome) ?? null;
}

/** Ход запуска: пункт или повтор с раундами. */
export type TraceItem = { step: Step; rounds?: undefined } | { step: Step; rounds: Round[]; max: number };
export interface Round {
  n: number;
  items: TraceItem[];
}
/**
 * Шаги записи идут подряд, путь тела повтора в каждом раунде один и тот же. Раунд вложенного повтора — его
 * собственный: границу внешнего раунда он не двигает.
 */
export function traceOf(steps: readonly Step[]): TraceItem[] {
  const out: TraceItem[] = [];
  for (let i = 0; i < steps.length;) {
    const step = steps[i++];
    if (!step) break;
    // Ветку, по которой сценарий не пошёл, показывает схема
    if (step.skip && step.label?.code === "branch") continue;
    if (step.label?.code !== "ctl.loop") {
      out.push({ step });
      continue;
    }
    const rounds: { n: number; steps: Step[] }[] = [];
    const inner: string[] = [];
    const from = `${step.path}.steps.`;
    for (let s = steps[i]; s?.path.startsWith(from); s = steps[++i]) {
      const { path, round = 1 } = s;
      const last = rounds.at(-1);
      if (!last || (last.n !== round && !inner.some((p) => path.startsWith(p)))) rounds.push({ n: round, steps: [s] });
      else last.steps.push(s);
      if (s.label?.code === "ctl.loop") inner.push(`${path}.steps.`);
    }
    const max = Number(step.label.params["maxRounds"]);
    out.push({ step, max, rounds: rounds.map((r) => ({ n: r.n, items: traceOf(r.steps) })) });
  }
  return out;
}
/** Последнее задание раунда: оно говорит, чем раунд закончился. */
export const lastTask = (items: readonly TraceItem[]): Step | undefined =>
  items.findLast((x) => isTaskStep(x.step))?.step;
