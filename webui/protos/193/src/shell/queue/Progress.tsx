import { useMutation } from "@tanstack/react-query";
import { cancelOperation } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { rowState, type Job, type JobRow } from "../../core/ops/queue";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { donePercent, stepsOf } from "./steps";

const ENDED = new Set(["ok", "kept", "fail", "cancel", "skip", "excl"]);

/** Ход операции по шагам. */
export function Progress({ job, onClose }: { job: Job; onClose: () => void }) {
  const t = useT();
  const { can } = useSystem();
  const problemText = useProblemText();
  const cancel = useMutation({
    mutationFn: () => cancelOperation(job.operation.id),
    onError: (e) => {
      toast(problemText(e));
    },
  });
  const { done, total, state } = job.operation;
  const steps = stepsOf(job);
  const now = [...steps].find(([, rows]) => rows.some((r) => !ENDED.has(rowState(job, r))))?.[0];
  return (
    <Dialog
      wide
      className="bbox-queue"
      title={t("queue.title", { title: job.title })}
      onClose={onClose}
      foot={
        <>
          {can("cancelOperation") && (
            <Button busy={cancel.isPending} onClick={() => cancel.mutate()}>
              {t("queue.cancel")}
            </Button>
          )}
          <span className="tfoot-gap" />
          <Button onClick={onClose}>{t("queue.fold")}</Button>
        </>
      }
    >
      <div className="bk-prog">
        <div className="bk-prog-l">
          <b>{t(state === "paused" ? "queue.paused" : "queue.running")}</b> {t("queue.of", { done, total })}
          {now !== undefined && ` · ${now}`}
        </div>
        <div className="rs-bar big">
          <i style={{ width: `${donePercent(job)}%` }} />
        </div>
      </div>
      <table className="bk-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t("bulk.col.step")}</th>
            <th>{t("queue.col.ops")}</th>
            <th>{t("queue.state")}</th>
          </tr>
        </thead>
        <tbody>
          {[...steps].map(([label, rows], i) => (
            <tr key={label}>
              <td className="bk-num">{i + 1}</td>
              <td>{label}</td>
              <td className="bk-num">{rows.length}</td>
              <td>
                <StepState job={job} rows={rows} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub" style={{ marginBlock: "10px 0" }}>
        {t("queue.note")}
      </p>
    </Dialog>
  );
}

function StepState({ job, rows }: { job: Job; rows: readonly JobRow[] }) {
  const t = useT();
  const states = rows.map((r) => rowState(job, r));
  const done = states.filter((s) => ENDED.has(s)).length;
  const bad = states.filter((s) => s === "fail").length;
  const kept = states.filter((s) => s === "kept").length;
  if (done === rows.length && kept && !bad)
    return <span className="bk-skip">{t("queue.step.doneKept", { n: kept })}</span>;
  if (done === rows.length)
    return bad ? (
      <span className="bk-bad">
        {t("queue.step.doneBad", { n: bad })}
        {kept > 0 && ` · ${t("queue.reportKept", { n: kept })}`}
      </span>
    ) : (
      <span className="bk-ok">{t("queue.step.ok")}</span>
    );
  if (done > 0 || states.includes("run"))
    return <span className="bk-run">{t("queue.step.runOf", { done, total: rows.length })}</span>;
  return <span className="sub">{t("queue.step.wait")}</span>;
}
