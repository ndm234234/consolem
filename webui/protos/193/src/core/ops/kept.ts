import type { OperationItemRequest, Unit } from "../api/gen/contract.schemas";
import { editsOf, same, valueAt, type Edit } from "../draft/draft";
import { queue, rowState, type Job, type JobRow } from "./queue";

/** Чего ждёт принятый шаг: значения, которые сервер запишет, и версия объекта до них. */
export interface Want {
  version: string;
  values: readonly Pick<Edit, "path" | "value">[];
}
/** Строкам отчёта — что просил их шаг. Без patch (команда, состав папок) ждать нечего. */
export const withWants = (
  rows: readonly JobRow[],
  items: readonly OperationItemRequest[],
  objects: readonly Pick<Unit, "uid" | "version">[],
): JobRow[] =>
  rows.map((row) => {
    const patch = row.item === undefined ? undefined : items[row.item]?.patch;
    const version = objects.find((u) => u.uid === row.uid)?.version;
    return patch && version !== undefined ? { ...row, want: { version, values: editsOf(patch) } } : row;
  });

/** Сервер записал всё, что просил шаг. Секрета он не отдаёт: что его сменили, видно только по версии. */
const isWritten = (unit: Unit, { version, values }: Want) =>
  values.every(({ path, value }) =>
    path[0] === "properties" && unit.secrets?.[path[1] ?? ""] !== undefined
      ? unit.version !== version
      : same(valueAt(unit, path), value),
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
