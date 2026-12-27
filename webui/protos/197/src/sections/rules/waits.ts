import type {
  RuleAfter,
  RuleAsk,
  RuleCheck,
  RuleStep,
  RuleTrigger,
  RuleWaitEvent,
} from "../../core/api/gen/contract.schemas";

// Ожидание в шагах правила: события, срок и ветки «дождались» и «не дождались».

/** Шаг, у которого бывают ветки */
export type BranchStep = RuleWaitEvent | RuleAsk | RuleCheck | RuleAfter;

/** Предел ожидания шага: час. Дольше — «без ограничения» */
export const WAIT_MAX = 3600;
const WAIT_SEC = 60;
/** Срок в пределе. Другой у «Дождаться конца» сервер не примет и у выключенного правила, и при «без ограничения» */
export const fitsWait = (sec: number) => Number.isInteger(sec) && sec >= 1 && sec <= WAIT_MAX;
/** События, которых ждёт шаг: любое из них кончает ожидание */
export const stepEvents = (s: RuleWaitEvent): RuleTrigger[] => [s.event, ...(s.moreEvents ?? [])];
/** Сколько событий ждёт один шаг, вместе с первым */
export const WAIT_EVENTS_MAX = 8;
/** Событие ещё не выбрали */
export const NO_EVENT: RuleTrigger = { source: "unit", event: "", target: null, match: {} };
export function withEvents(s: RuleWaitEvent, [event = NO_EVENT, ...more]: readonly RuleTrigger[]): RuleWaitEvent {
  const next = { ...s, event };
  delete next.moreEvents;
  return more.length ? { ...next, moreEvents: more } : next;
}
const WAITING: readonly unknown[] = ["wait", "waitEvent", "ask", "after"];
/** Шаг ждёт: время, событие, ответ или конец прежнего шага */
export const isWaiting = (s: RuleStep): boolean => "control" in s && WAITING.includes(s.control);
/** Ждать без ограничения времени */
export const isNoLimit = (s: RuleStep): boolean => "noLimit" in s && s.noLimit === true;
/** Срока нет — ветки «не дождались» тоже нет: её шаги уходят. Поле срока закрыто: неверное число в нём не оставляем */
export function withNoLimit<T extends RuleWaitEvent | RuleAfter>(s: T, on: boolean): T {
  const next = { ...s };
  delete next.noLimit;
  if (!on) return next;
  return { ...next, noLimit: true, sec: fitsWait(s.sec) ? s.sec : WAIT_SEC, ...(s.no?.length && { no: [] }) };
}

/** Ветки «да» и «нет». Срока нет — ветки «не дождались» тоже нет; шаги в ней показываем: их убирает человек */
export function yesNo(s: BranchStep): ["yes" | "no", RuleStep[]][] {
  const { yes = [], no = [] } = s;
  return isNoLimit(s) && !no.length
    ? [["yes", yes]]
    : [
        ["yes", yes],
        ["no", no],
      ];
}
