import { useQueryClient } from "@tanstack/react-query";
import { retryFailedOperation, revertOperation } from "../core/api/gen/contract";
import type { Operation } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import {
  dismiss,
  itemOf,
  queue,
  rowState,
  runAfter,
  showJob,
  tally,
  track,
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
      const { ok, failed, items } = await track(t("queue.revert"), await revertOperation(id));
      if (queue.getState().job?.operation.id === id) dismiss();
      const bad = items.find((i) => i.state === "fail");
      toast(
        bad
          ? t("queue.revertedPart", { n: ok, failed, reason: problemText({ ...bad, code: bad.code ?? "" }) })
          : t("queue.reverted", { n: ok }),
      );
      for (const back of after.toReversed()) await back();
    } catch (e) {
      toast(problemText(e));
    }
    refresh();
  };

  /** after — шаги после операции своими запросами: идут, только когда она прошла целиком. */
  const run = async (
    title: string,
    operation: Operation,
    rows: readonly JobRow[],
    after?: readonly AfterStep[],
  ): Promise<Operation> => {
    const op = await showJob({ title, operation, rows, ...(after?.length && { after }) });
    const shown = queue.getState().job;
    const { job, undos } = await runAfter(
      shown?.operation.id === op.id ? shown : { title, operation: op, rows, ...(after?.length && { after }) },
    );
    refresh();
    const { ok, fail, cancel, skip, excl } = tally(job);
    if (fail + cancel > 0 || queue.getState().open) {
      queue.setState({ open: true });
      return op;
    }
    const steps = new Set(rows.map((r) => r.step));
    const label = steps.size === 1 ? ([...steps][0] ?? "") : t("queue.ops", { n: ok });
    // Повтор одних шагов после операции операцию второй раз не откатывает
    const canUndo = ok > 0 && op.revertible && system.can("revertOperation") && rows.some((r) => !r.own);
    const left = skip + excl;
    toast(
      canUndo
        ? t("queue.applied", { label, n: ok })
        : left
          ? t("queue.appliedLeft", { label, n: left })
          : t("queue.appliedOnly", { label }),
      canUndo ? { label: t("common.undo"), run: () => void undo(op.id, undos) } : undefined,
    );
    return op;
  };

  const retry = async (job: Job) => {
    try {
      if (job.refused) {
        // Как у неудачных шагов: ход повтора — в окне очереди
        queue.setState({ job: null, open: true });
        await job.refused.again(t("queue.retryTitle", { title: job.title }));
        return;
      }
      const title = t("queue.retryTitle", { title: job.title });
      // Шаги после операции, которые не прошли или не начались, повтор берёт сам — после повтора операции
      const late = (job.after ?? []).filter(({ row }) => {
        const at = job.rows[row];
        return at && ["fail", "cancel"].includes(rowState(job, at));
      });
      const lateRows = late
        .flatMap(({ row }) => job.rows[row] ?? [])
        .map((r) => ({ ...r, own: { state: "wait" as const } }));
      if (!job.operation.items.some((i) => i.state === "fail") && late.length) {
        // Операция прошла, не прошли только шаги после неё: повторить их
        queue.setState({ open: true });
        await run(
          title,
          job.operation,
          lateRows,
          late.map((s, i) => ({ ...s, row: i })),
        );
        return;
      }
      const op = await retryFailedOperation(job.operation.id);
      queue.setState({ open: true });
      const rows = retried(job, op);
      await run(
        title,
        op,
        [...rows, ...lateRows],
        late.map((s, i) => ({ ...s, row: rows.length + i })),
      );
    } catch (e) {
      toast(problemText(e));
    }
  };
  return { run, retry };
}

/** Строки повтора: неудачные, в порядке шагов новой операции. */
function retried(job: Job, { items }: Operation): JobRow[] {
  const failed = job.operation.items.filter((i) => i.state === "fail");
  return job.rows
    .filter((row) => !row.own && rowState(job, row) === "fail")
    .map((row) => {
      const was = itemOf(job, row);
      const at = was ? items[failed.indexOf(was)] : undefined;
      return { ...row, ...(at && { item: at.index }) };
    });
}
