import { useT } from "../core/i18n/I18n";
import { dismiss, isDone, queue, rowState, tally, useQueue } from "../core/ops/queue";
import { Icon } from "../ui/Icon";
import { Progress } from "./queue/Progress";
import { Report } from "./queue/Report";
import { donePercent, stepsOf } from "./queue/steps";

/** Ход групповой операции в шапке; щелчок — окно хода, а в конце — отчёт. */
export function QueueStatus() {
  const t = useT();
  const job = useQueue((s) => s.job);
  const open = useQueue((s) => s.open);
  if (!job) return null;
  const { done, total } = job.operation;
  const finished = isDone(job);
  const { kept, fail, cancel } = tally(job);
  const bad = fail + cancel;
  const now = [...stepsOf(job)].find(([, rows]) => rows.some((r) => ["wait", "run"].includes(rowState(job, r))))?.[0];
  const number = finished ? t("queue.done") : t("queue.of", { done, total });
  const text = finished
    ? bad
      ? t("queue.bad", { n: bad })
      : kept
        ? t("queue.kept", { n: kept })
        : t("queue.report")
    : (now ?? "…");
  const close = () => queue.setState({ open: false });
  return (
    <div className="hd-status" id="hdStatus">
      <button
        type="button"
        className={["rs-btn", finished && (bad ? "bad" : !kept && "ok")].filter(Boolean).join(" ")}
        title={`${t("queue.title", { title: job.title })} — ${number}${finished ? "" : ` · ${text}`}`}
        onClick={() => queue.setState({ open: true })}
      >
        <span className="rs-l1">
          <span className="rs-n">{number}</span>
          <span className="rs-l2">{text}</span>
        </span>
        <span className="rs-bar" aria-hidden="true">
          <i style={{ width: `${donePercent(job)}%` }} />
        </span>
      </button>
      {finished && (
        <button type="button" className="rs-x" aria-label={t("common.hide")} title={t("common.hide")} onClick={dismiss}>
          <Icon name="x" />
        </button>
      )}
      {open &&
        (finished ? (
          <Report key={job.operation.id} job={job} onClose={close} />
        ) : (
          <Progress job={job} onClose={close} />
        ))}
    </div>
  );
}
