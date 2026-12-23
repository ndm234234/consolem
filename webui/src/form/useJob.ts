import { useQueryClient } from "@tanstack/react-query";
import { retryFailedOperation, revertOperation } from "../core/api/gen/contract";
import type { Operation } from "../core/api/gen/contract.schemas";
import { countsOf, isKept } from "../core/api/problem";
import { unitKey } from "../core/units/queries";
import { covers, drafts, dropApplied, setErrors } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import {
  dismiss,
  isRunning,
  itemOf,
  queue,
  rowState,
  runAfter,
  showJob,
  tally,
  track,
  updateJob,
  type AfterStep,
  type Job,
  type JobRow,
} from "../core/ops/queue";
import { toast } from "../ui/toasts";

/** Операция с планом: ход в шапке, в конце — уведомление с «Отменить», а при неудаче — отчёт. */
export function useJob() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const refresh = () => {
    for (const key of ["unit", "units", "tree"]) void client.invalidateQueries({ queryKey: [key] });
  };

  /** Откатить операцию, затем шаги после неё — в обратном порядке. */
  const undo = async (id: string, after: readonly (() => Promise<void>)[] = []) => {
    try {
      const { ok, kept, failed, bad } = countsOf(await track(t("queue.revert"), await revertOperation(id)));
      if (queue.getState().job?.operation.id === id) dismiss();
      const said = bad
        ? t("queue.revertedPart", { n: ok, failed, reason: problemText({ ...bad, code: bad.code ?? "" }) })
        : (ok > 0 || !kept) && t("queue.reverted", { n: ok });
      toast([said, kept > 0 && t("queue.accepted", { n: kept })].filter(Boolean).join(". "));
      for (const back of after.toReversed()) await back();
    } catch (e) {
      toast(problemText(e));
    }
    refresh();
  };

  /** after — шаги после операции своими запросами: идут, только когда она прошла целиком. more — что ещё знает отчёт:
   * операции до повтора, запросы до операции. */
  const run = async (
    title: string,
    operation: Operation,
    rows: readonly JobRow[],
    after?: readonly AfterStep[],
    more: Pick<Job, "earlier" | "before" | "busy"> = {},
  ): Promise<Operation> => {
    const asked: Job = { ...more, title, operation, rows, ...(after?.length && { after }) };
    const op = await showJob(asked);
    const shown = queue.getState().job;
    const { job, undos } = await runAfter(shown?.operation.id === op.id ? shown : { ...asked, operation: op });
    refresh();
    const { ok, kept, fail, cancel, skip, excl } = tally(job);
    if (fail + cancel > 0 || queue.getState().open) {
      queue.setState({ open: true });
      return op;
    }
    const steps = new Set(rows.map((r) => r.step));
    const label = steps.size === 1 ? ([...steps][0] ?? "") : t("queue.ops", { n: ok });
    // Повтор одних шагов после операции операцию второй раз не откатывает
    const canUndo = ok > 0 && op.revertible && system.can("revertOperation") && rows.some((r) => !r.own);
    const left = skip + excl;
    const applied = canUndo
      ? t("queue.applied", { label, n: ok })
      : left
        ? t("queue.appliedLeft", { label, n: left })
        : t("queue.appliedOnly", { label });
    // Принятое ещё не применено: уведомление говорит об этом отдельно
    const accepted = [t("queue.accepted", { n: kept }), !ok && left > 0 && t("queue.reportLeft", { n: left })];
    toast(
      kept ? [ok > 0 && applied, accepted.filter(Boolean).join(" · ")].filter(Boolean).join(". ") : applied,
      canUndo ? { label: t("common.undo"), run: () => void undo(op.id, undos) } : undefined,
    );
    return op;
  };

  const retry = async (job: Job) => {
    // Второй щелчок и «Вернуть выполненное» ждут: повтор и возврат вместе сервер не остановит
    if (isRunning(queue.getState().job)) return;
    const { id } = job.operation;
    updateJob(id, (now) => ({ ...now, busy: "settle" }));
    const earlier = [job, ...(job.earlier ?? [])];
    const more = { earlier, ...(job.before && { before: job.before }) };
    try {
      if (job.refused) {
        // Как у неудачных шагов: ход повтора — в окне очереди
        queue.setState({ job: null, open: true });
        await job.refused.again(t("queue.retryTitle", { title: job.title }));
        return;
      }
      const title = t("queue.retryTitle", { title: job.title });
      // Шаги после операции, которые не прошли или не начались, повтор берёт сам — после повтора операции.
      // И те, что выполнены не до конца: правилу не хватило детектора, который создаст повтор
      const late = (job.after ?? []).filter(({ row, more }) => {
        const at = job.rows[row];
        return at && (["fail", "cancel"].includes(rowState(job, at)) || more?.());
      });
      const lateRows = late
        .flatMap(({ row }) => job.rows[row] ?? [])
        .map((r) => ({ ...r, own: { state: "wait" as const } }));
      if (!job.operation.items.some((i) => i.state === "fail" && !isKept(i)) && late.length) {
        // Операция прошла, не прошли только шаги после неё: повторить их
        queue.setState({ open: true });
        await run(
          title,
          job.operation,
          lateRows,
          late.map((s, i) => ({ ...s, row: i })),
          more,
        );
        return;
      }
      const op = await retryFailedOperation(job.operation.id);
      queue.setState({ open: true });
      const rows = retried(job, op);
      try {
        const done = await run(
          title,
          op,
          [...rows, ...lateRows],
          late.map((s, i) => ({ ...s, row: rows.length + i })),
          { ...more, busy: "settle" },
        );
        await settleRetried(rows, done);
      } finally {
        updateJob(op.id, (now) => ({ ...now, busy: undefined }));
      }
    } catch (e) {
      toast(problemText(e));
    } finally {
      // Повтор не начался: на экране прежний отчёт
      updateJob(id, (now) => ({ ...now, busy: undefined }));
    }
  };
  /** Повтор прошёл: правок, которые он записал, в черновике больше нет, отказов о них — тоже. Сначала новое значение,
   * потом снять правку. Принятую строку не трогаем: её номер — из прежней операции. */
  const settleRetried = async (rows: readonly JobRow[], { items }: Operation) => {
    const written = new Map(
      rows
        .filter((r) => r.want && !r.accepted && items.some((i) => i.index === r.item && i.state === "ok"))
        .map((r) => [r.uid, r.want?.values ?? []]),
    );
    for (const [uid, values] of written) {
      await client.invalidateQueries({ queryKey: unitKey(uid) });
      dropApplied(
        uid,
        values.map(({ path, value }) => ({ path, from: undefined, to: value })),
      );
      const refused = drafts.getState().errors[uid] ?? [];
      const left = refused.filter((e) => !values.some(({ path }) => covers(e, path)));
      if (left.length < refused.length) setErrors(uid, left);
    }
  };
  return { run, retry };
}

/** Строки повтора: неудачные, в порядке шагов новой операции, и принятые, которых ещё ждём.
 * Сервер повторяет и принятые шаги, но его ответ о них не новость: правка уже принята или применена. */
function retried(job: Job, { items }: Operation): JobRow[] {
  const failed = job.operation.items.filter((i) => i.state === "fail");
  return job.rows.flatMap((row): JobRow[] => {
    const state = rowState(job, row);
    if (state === "kept") return [{ ...row, accepted: true }];
    if (row.own || state !== "fail") return [];
    const was = itemOf(job, row);
    const at = was ? items[failed.indexOf(was)] : undefined;
    return [{ ...row, ...(at && { item: at.index }) }];
  });
}
