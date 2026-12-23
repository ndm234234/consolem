import type { Operation, OperationItem } from "../api/gen/contract.schemas";
import { isLost } from "../api/lost";
import { isKept } from "../api/problem";
import { hasAbility, isOf } from "../kinds/abilities";
import type { System } from "../kinds/system";
import { itemOf, kindOf, rowState, type Job, type JobRow, type RowState, type Stays } from "./queue";

/** Строка отчёта с тем, чем она кончилась. */
interface Line {
  row: JobRow;
  state: RowState;
  item: OperationItem | undefined;
}
/** Операция и всё, что она сделала. */
export interface Link {
  operation: Operation;
  lines: readonly Line[];
}

/** Операции, которые возвращают вместе, от новой к старой: повтор и то, что он повторял. Повтор одних шагов после
 * операции новой операции не заводит — она здесь одна. */
export function linksOf(job: Job): Link[] {
  const links = new Map<string, Link>();
  for (const at of [job, ...(job.earlier ?? [])]) {
    const { operation, rows } = at;
    const own = rows.map((row): Line => ({ row, state: rowState(at, row), item: itemOf(at, row) }));
    const lines = links.get(operation.id)?.lines ?? [];
    links.set(operation.id, { operation, lines: [...lines, ...own] });
  }
  return [...links.values()];
}
/** Удачные строки. Шаг после операции, который повтор доделал (правило взяло ещё детектор), — одна строка. */
export function doneLines(links: readonly Link[]): Line[] {
  const said = new Set<string>();
  return links
    .flatMap((l) => l.lines)
    .filter(({ row, state }) => {
      if (state !== "ok") return false;
      if (!row.own) return true;
      const key = JSON.stringify([row.uid, row.step, row.name]);
      return !said.has(key) && said.add(key);
    });
}
/** Сколько из просимого применено — вместе с прошлыми попытками. */
export function sumOf(job: Job): { ok: number; total: number; stopped: boolean } {
  const first = job.earlier?.at(-1) ?? job;
  return {
    ok: doneLines(linksOf(job)).length,
    total: first.rows.filter((r) => !r.left).length,
    stopped: job.operation.items.some((i) => i.state === "cancel"),
  };
}

/** Сервер не сказал, чем кончилась строка: «не применено», «не возвращено» и «не удалено» о ней — неправда. */
export const isUnsure = (job: Job, row: JobRow): boolean =>
  rowState(job, row) === "fail" &&
  (job.refused
    ? isLost(job.refused.error)
    : kindOf(job) !== "apply" && !!row.own && row.own.error === undefined && !row.stays);

/** Место тома: сервер его при откате не меняет (хук fixed профиля vms.volume/1) */
const PLACE = new Set("disk mode dir file bucket region path host port proto endpoint style account".split(" "));
/** Почему сервер не вернёт эту удачную строку; null — вернёт или консоль этого не знает. */
export function staysOf(system: Pick<System, "kinds" | "can">, { row, item }: Omit<Line, "state">): Stays | null {
  if (row.own) return row.own.undo ? null : "after";
  // Применилось позже операции: в её итоге шаг неудачный, откат его не берёт
  if (row.accepted || row.applied || item?.state !== "ok") return "later";
  if (!row.sent) return null;
  const { item: asked, kind = "", secrets = {} } = row.sent;
  if (asked.delete) return hasAbility(system, kind, "restore") ? null : "delete";
  if (asked.action !== undefined) return "action";
  if (asked.folders) return "folders";
  const names = Object.keys(asked.patch?.properties ?? {});
  const schema = system.kinds.get(kind)?.schema["properties"] as Record<string, { writeOnly?: boolean }> | undefined;
  if (names.some((n) => secrets[n] !== undefined || schema?.[n]?.writeOnly)) return "secret";
  if (names.includes("sizeBytes")) return "size";
  return isOf(system, kind, "vms.volume/1") && names.some((n) => PLACE.has(n)) ? "place" : null;
}

/** Итог отката каждого удачного шага, по номеру шага. Откат идёт в обратном порядке; шаг, о котором он молчит,
 * возвращённым не считается. */
export function revertedBy(done: Operation, back: Operation): Map<number, OperationItem> {
  const out = new Map<number, OperationItem>();
  const left = done.items.filter((i) => i.state === "ok").reverse();
  for (const item of back.items.toSorted((a, b) => a.index - b.index)) {
    const at = left.findIndex((i) => i.targetId === item.targetId);
    if (at < 0) continue;
    // Пропущенные до него шаги откат не назвал
    const [step] = left.splice(0, at + 1).slice(-1);
    if (step) out.set(step.index, item);
  }
  return out;
}

/** Строка отчёта о возврате. */
export function backRow({ row }: Pick<Line, "row">, own: NonNullable<JobRow["own"]>, stays: Stays | null): JobRow {
  const { uid, name, step, rule, system, sent, plan } = row;
  return {
    uid,
    name,
    step,
    ...(rule && { rule }),
    ...(system && { system }),
    ...(sent && { sent }),
    ...(plan && { plan }),
    ...(stays && own.state !== "ok" && { stays }),
    own,
  };
}
/** Чем кончился возврат шага: «возвращено» — только если это сказал сервер. */
export function backState(item: OperationItem | undefined): NonNullable<JobRow["own"]> {
  if (item?.state === "ok") return { state: "ok" };
  if (item?.state === "cancel") return { state: "cancel" };
  return item && isKept(item) ? { state: "kept" } : { state: "fail", ...(item && { error: item }) };
}
