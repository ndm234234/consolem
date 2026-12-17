import type { Operation, Problem } from "./gen/contract.schemas";

/** Отказ сервера. status 0 — ответа не было: обрыв сети или не тот ответ. */
export class ApiError extends Error {
  readonly status: number;
  readonly problem: Problem | null;
  constructor(status: number, problem: Problem | null) {
    super(`API: ${status} ${problem?.code ?? ""}`.trim());
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
  }
}

type Failure = Pick<Problem, "code" | "field" | "params">;

/** Правка принята и применится позже: SERVER_OFFLINE с params.kept — не отказ. */
export function isKept(problem: { code: string | null; params?: object } | null | undefined): boolean {
  return problem?.code === "SERVER_OFFLINE" && !!(problem.params as Record<string, unknown> | undefined)?.["kept"];
}

/** Итог операции числами: принятые шаги — не отказы. bad — первый настоящий отказ. */
export function countsOf({ ok, failed, items }: Pick<Operation, "ok" | "failed" | "items">) {
  const kept = items.filter(isKept).length;
  return { ok, kept, failed: failed - kept, bad: items.find((i) => i.state === "fail" && !isKept(i)) };
}

/**
 * Ключи словаря для отказа, от точного к общему: problem.КОД.причина → problem.КОД → problem.other.
 * Текст message сервера — для журнала, не для экрана.
 */
export function problemKeys(error: unknown): { keys: string[]; code: string } {
  const problem = error instanceof ApiError ? error.problem : isFailure(error) ? error : null;
  if (!problem) return { keys: ["problem.noAnswer"], code: "" };
  const code = problem.code;
  const keys = [`problem.${code}`, "problem.other"];
  const reason = isKept(problem) ? "kept" : problem.params?.["reason"];
  if (typeof reason === "string") keys.unshift(`problem.${code}.${reason}`);
  // Не хватает права класса: params.right {class, level} (403, класс macro — с 0.79.0)
  const right = problem.params?.["right"];
  if (typeof right === "object" && right !== null && "class" in right && typeof right.class === "string")
    keys.unshift(`problem.${code}.${right.class}`);
  // В итоге операции поле — в params
  const at = problem.field ?? problem.params?.["field"];
  const field = /\/(?:properties\/)?(name|short|replicaFrom)$/.exec(typeof at === "string" ? at : "")?.[1];
  if (field) keys.unshift(`problem.${code}.${field}`);
  return { keys, code };
}

/** Итог по объекту группового запроса: { code, params } */
function isFailure(value: unknown): value is Failure {
  return typeof value === "object" && value !== null && "code" in value && typeof value.code === "string";
}
