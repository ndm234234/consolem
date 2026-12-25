import type { OperationItemRequest, Unit } from "../api/gen/contract.schemas";
import { editsOf, sameAt, valueAt, type Edit } from "../draft/draft";
import { queue, rowState, type Job, type JobRow } from "./queue";

/** Чего ждёт принятый шаг: значения, которые сервер запишет, и версия объекта до них. */
export interface Want {
  version: string;
  values: readonly Pick<Edit, "path" | "value">[];
}
/** Строкам отчёта — запрос их шага и чего ждать, если сервер его только принял. Без patch (команда, состав папок)
 * ждать нечего. */
export const withWants = (
  rows: readonly JobRow[],
  items: readonly OperationItemRequest[],
  objects: readonly (Pick<Unit, "uid" | "version"> & Partial<Pick<Unit, "kind" | "secrets">>)[],
): JobRow[] =>
  rows.map((row) => {
    const item = row.item === undefined ? undefined : items[row.item];
    if (!item) return row;
    const unit = objects.find((u) => u.uid === row.uid);
    const { version, kind, secrets } = unit ?? {};
    const sent = { item, ...(kind !== undefined && { kind }), ...(secrets && { secrets }) };
    return {
      ...row,
      sent,
      ...(item.patch && version !== undefined && { want: { version, values: editsOf(item.patch) } }),
    };
  });

/** Сервер записал всё, что просил шаг. Секрета он не отдаёт: что его сменили, видно только по версии. */
const isWritten = (unit: Unit, { version, values }: Want) =>
  values.every(({ path, value }) =>
    path[0] === "properties" && unit.secrets?.[path[1] ?? ""] !== undefined
      ? unit.version !== version
      : sameAt(path, valueAt(unit, path), value),
  );

/** Объекты, чьи принятые шаги сервер ещё не применил. */
export const waitingOf = (job: Job | null): string[] =>
  job ? [...new Set(job.rows.filter((r) => r.want && rowState(job, r) === "kept").map((r) => r.uid))] : [];

/** Пришли свежие объекты: принятые шаги, которые сервер применил, отчёт называет применёнными. true — такие есть. */
export function settleKept(units: readonly Unit[]): boolean {
  const { job } = queue.getState();
  if (!job) return false;
  const byUid = new Map(units.map((u) => [u.uid, u]));
  const rows = job.rows.map((r): JobRow => {
    const unit = byUid.get(r.uid);
    return unit && r.want && rowState(job, r) === "kept" && isWritten(unit, r.want) ? { ...r, applied: true } : r;
  });
  if (rows.every((r, i) => r === job.rows[i])) return false;
  queue.setState({ job: { ...job, rows } });
  return true;
}
