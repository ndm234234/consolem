import { useMemo } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { getOperation } from "../api/gen/contract";
import type { Operation, OperationItem, OperationItemRequest, Unit } from "../api/gen/contract.schemas";
import { isKept } from "../api/problem";
import type { Edit } from "../draft/draft";
import type { DraftStep } from "../draft/drafts";
import type { Place } from "../nav/link";
import type { Want } from "./kept";

/** Запрос шага и что о его объекте знали до него: по ним видно, чего сервер назад не вернёт. */
export interface Sent {
  item: OperationItemRequest;
  kind?: string;
  secrets?: Unit["secrets"];
}
/** Что строка плана унесла из черновика: правки объекта (base — он до них) или шаг. */
export type Planned = { base: Unit; edits: readonly Edit[]; follows?: string } | { step: DraftStep };
/** Почему выполненное назад не вернуть. */
export type Stays = "delete" | "action" | "folders" | "secret" | "size" | "place" | "later" | "after";
/** Строка отчёта: что сделали с объектом. */
export interface JobRow {
  uid: string;
  name: string;
  /** Шаг словами: «Выключить» */
  step: string;
  /** Номер шага операции; у того, кто в неё не вошёл, его нет */
  item?: number;
  left?: { state: "skip" | "excl"; reason: string };
  /** Строка не операции — шаг после неё своим запросом (Job.after): состояние и отказ ведёт очередь */
  own?: {
    state: RowState;
    error?: unknown;
    /** Что ещё сказать в «Подробностях» */ note?: string;
    /** Обратный запрос выполненного шага */ undo?: Undo;
  };
  /** Строка — правило, а не объект: uid у неё пустой. id — правило уже есть на сервере */
  rule?: { id?: string };
  /** Строка — настройка всей системы, а не объект: где её правят */
  system?: Place;
  /** Что просил шаг: по этому видно, что сервер применил принятое */
  want?: Want;
  /** Шаг сервер принял ещё до повтора: что повтор ответил о нём, не важно */
  accepted?: true;
  /** Принятый шаг сервер уже применил */
  applied?: boolean;
  sent?: Sent;
  /** Вернуть в черновик вместе с выполненным. Групповая правка черновика не ведёт: у её строк этого нет */
  plan?: Planned;
  /** Отчёт о возврате: почему строку вернуть нельзя */
  stays?: Stays;
}
type Undo = () => Promise<void>;
/** Правило, которое записал шаг. */
interface MadeRule {
  rule: string;
  undo?: Undo;
  note?: string;
}
/** Шаг после операции: свой запрос строки row, только когда операция прошла целиком. Ответ — его обратный запрос
 * или правило, которое он записал. */
export interface AfterStep {
  row: number;
  run: () => Promise<Undo | MadeRule | undefined>;
  /** Своё условие вместо «операция прошла целиком»: правилу хватает и части детекторов */
  ready?: (operation: Operation) => boolean;
  /** Почему шаг не начинался; нет — «отменено до выполнения» */
  why?: (operation: Operation) => string;
  /** Выполнен, но не до конца: повтор неудачных строк зовёт его снова */
  more?: () => boolean;
}
/** Возврат выполненного, который не дошёл до конца: нажать ещё раз — консоль продолжит, а не начнёт заново. */
export interface Back {
  /** По id операции: её откат на сервере и, когда он кончился, строки его итога */
  made: ReadonlyMap<string, { operation?: Operation; rows?: readonly JobRow[] }>;
  /** Итог отката не прочитался: вернулось ли, неизвестно */
  unread?: true;
  /** Почему возврат не прошёл */
  error?: unknown;
  /** Что не легло в план, когда возврат останавливался: сказать об этом в конце */
  lost?: readonly string[];
  gone?: readonly string[];
}
/** Операция, которую выполняет сервер. */
export interface Job {
  /** О чём отчёт; нет — о применении */
  kind?: "return" | "delete";
  title: string;
  operation: Operation;
  rows: readonly JobRow[];
  /** Сервер операцию не принял: ни один шаг не выполнен */
  refused?: { error: unknown; again: (title: string) => Promise<unknown> };
  /** Шаги после операции (правило детектора) */
  after?: readonly AfterStep[];
  /** Повтор: операции до него, от новой к старой. Возвращают их вместе */
  earlier?: readonly Job[];
  /** Что консоль применила своими запросами до операции: их возврат не касается */
  before?: readonly string[];
  /** Что ещё сказать над таблицей отчёта о возврате */
  notes?: readonly string[];
  /** Отчёт о возврате, который остановился на середине: исходный отчёт, из него консоль возвращает остальное */
  rest?: Job;
  /** Удаление: повторить его для неудалённых */
  repeat?: () => Promise<void>;
  /** Операция кончилась, а консоль ещё занята: пишет итог повтора в черновик, возвращает выполненное, повторяет удаление */
  busy?: "settle" | "return" | "delete" | undefined;
  back?: Back | undefined;
}
interface Queue {
  job: Job | null;
  /** Открыто окно хода или отчёта */
  open: boolean;
  /** Чья строка «не применено» на карточке больше не нужна */
  hushed: ReadonlySet<string>;
}
export const queue = createStore<Queue>(() => ({ job: null, open: false, hushed: new Set() }));
export const useQueue = <T>(pick: (s: Queue) => T): T => useStore(queue, pick);

/** kept — сервер шаг принял и применит позже (isKept) */
export type RowState = "wait" | "run" | "ok" | "kept" | "fail" | "cancel" | "skip" | "excl";
export const itemOf = ({ operation }: Job, row: JobRow) => operation.items.find((i) => i.index === row.item);
export const rowState = (job: Job, row: JobRow): RowState =>
  row.left?.state ??
  // Шаг после операции, которую сервер не принял, не начинался
  (row.own && job.refused ? "cancel" : row.own?.state) ??
  (job.refused ? "fail" : undefined) ??
  stateOf(itemOf(job, row), row) ??
  "wait";
const stateOf = (item: OperationItem | undefined, { accepted, applied }: JobRow): RowState | undefined =>
  accepted || (item?.state === "fail" && isKept(item)) ? (applied ? "ok" : "kept") : item?.state;
/** Сколько строк в каждом состоянии. */
export function tally(job: Job): Record<RowState, number> {
  const out = { wait: 0, run: 0, ok: 0, kept: 0, fail: 0, cancel: 0, skip: 0, excl: 0 };
  for (const row of job.rows) out[rowState(job, row)]++;
  return out;
}
export const isDone = (job: Job) =>
  job.operation.state === "done" && !job.rows.some((r) => r.own && ["wait", "run"].includes(rowState(job, r)));

/** Консоль сама ещё занята операцией. */
export const isActive = (job: Job | null) => job !== null && (!isDone(job) || job.busy !== undefined);
/** Чем кончился возврат, неизвестно. Правки, которые он вернёт в план, есть только здесь: убрать операцию с экрана
 * нельзя, пока человек не узнал итог. */
export const isUnread = (job: Job | null) => job?.back?.unread === true;
/** Место в шапке занято: вторую операцию консоль не начинает (старая — js/queue.js, startQueue). */
export const isRunning = (job: Job | null) => isActive(job) || isUnread(job);
/** О чём отчёт. Откат, начатый из уведомления или журнала, — тоже возврат. */
export const kindOf = ({ kind, operation }: Job) => kind ?? (operation.revertOf ? "return" : "apply");

const NOBODY: ReadonlySet<string> = new Set();
/** Объекты, которые сейчас меняет операция. */
export const busyOf = (job: Job | null): ReadonlySet<string> =>
  job && (!isDone(job) || job.busy === "return") ? new Set(job.operation.items.map((i) => i.targetId)) : NOBODY;
export function useBusy(): ReadonlySet<string> {
  const job = useQueue((s) => s.job);
  return useMemo(() => busyOf(job), [job]);
}

/** Операцию на экране ведут двое: её ход и принятые шаги (settleKept). Каждый меняет своё в том, что там сейчас. */
export function updateJob(id: string, change: (job: Job) => Job) {
  queue.setState((s) => (s.job?.operation.id === id ? { job: change(s.job) } : s));
}

type Read = (id: string) => Promise<Operation>;
/** Следить за операцией до конца. Мгновенная на экране не появляется. */
export async function track(
  title: string,
  operation: Operation,
  names: ReadonlyMap<string, string> = new Map(),
  pause = 400,
  read: Read = getOperation,
): Promise<Operation> {
  if (operation.state === "done") return operation;
  // Место в шапке занято: эту операцию ждём молча
  if (isRunning(queue.getState().job)) return untilDone(operation, pause, read);
  const rows = operation.items.map(({ targetId, index }) => ({
    uid: targetId,
    name: names.get(targetId) ?? targetId,
    step: title,
    item: index,
  }));
  return showJob({ title, operation, rows }, pause, read);
}
/** Показать операцию и следить за ней до конца. */
export async function showJob(job: Job, pause = 400, read: Read = getOperation): Promise<Operation> {
  queue.setState({ job, hushed: new Set() });
  return untilDone(job.operation, pause, read, (operation) => {
    updateJob(operation.id, (now) => ({ ...now, operation }));
  });
}
/** Дождаться конца операции. */
export async function untilDone(
  start: Operation,
  pause = 400,
  read: Read = getOperation,
  onStep?: (operation: Operation) => void,
): Promise<Operation> {
  let op = start;
  // Обрыв связи операцию не прерывает: спрашиваем снова, но не бесконечно
  let misses = 0;
  while (op.state !== "done") {
    await new Promise((ok) => setTimeout(ok, pause));
    try {
      op = await read(op.id);
      misses = 0;
    } catch (e) {
      if (++misses > 5) throw e;
      continue;
    }
    onStep?.(op);
  }
  return op;
}
export const NO_OPERATION: Operation = {
  id: "",
  state: "done",
  createdAt: "",
  finishedAt: null,
  revertOf: null,
  retryOf: null,
  redoOf: null,
  total: 0,
  done: 0,
  ok: 0,
  failed: 0,
  cancelled: 0,
  items: [],
  single: false,
  revertible: false,
  redoable: false,
};
/** Сервер операцию не принял: отчёт, из которого её отправляют снова. before — что консоль применила отдельно до неё. */
export function showRefused(
  title: string,
  rows: readonly JobRow[],
  refused: NonNullable<Job["refused"]>,
  before: readonly string[] = [],
) {
  const job: Job = { title, operation: NO_OPERATION, rows, refused, ...(before.length && { before }) };
  queue.setState({ job, open: true, hushed: new Set() });
}
/** Шаги после законченной операции: по одному, если в ней нет отказов (принятый шаг — не отказ); иначе они «отменены до выполнения».
 * Ход — в строках очереди. Ответ — итог и обратные запросы выполненных шагов. */
export async function runAfter(start: Job): Promise<{ job: Job; undos: (() => Promise<void>)[] }> {
  let job = start;
  const undos: (() => Promise<void>)[] = [];
  const mark = (row: number, own: NonNullable<JobRow["own"]>, rule?: JobRow["rule"]) => {
    const marked = (of: Job): Job => ({
      ...of,
      rows: of.rows.map((r, i) => (i === row ? { ...r, own, ...(rule && { rule }) } : r)),
    });
    job = marked(job);
    updateJob(job.operation.id, marked);
  };
  const passed = !job.refused && job.operation.items.every((i) => i.state === "ok" || isKept(i));
  for (const step of job.after ?? []) {
    if (!(step.ready?.(job.operation) ?? passed)) {
      const note = step.why?.(job.operation);
      mark(step.row, { state: "cancel", ...(note !== undefined && { note }) });
      continue;
    }
    mark(step.row, { state: "run" });
    try {
      const made = await step.run();
      const rule = typeof made === "object" ? made : undefined;
      const undo = typeof made === "function" ? made : rule?.undo;
      if (undo) undos.push(undo);
      mark(
        step.row,
        { state: "ok", ...(rule?.note !== undefined && { note: rule.note }), ...(undo && { undo }) },
        rule && { id: rule.rule },
      );
    } catch (error) {
      mark(step.row, { state: "fail", error });
    }
  }
  return { job, undos };
}
/** Убрать законченную операцию с экрана. */
export function dismiss() {
  queue.setState({ job: null, open: false });
}
/** Правки объекта сброшены: о неудаче карточка больше не говорит. */
export function hush(uid: string) {
  queue.setState((s) => ({ hushed: new Set([...s.hushed, uid]) }));
}
