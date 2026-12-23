import { useT } from "../core/i18n/I18n";
import { isUnsure } from "../core/ops/giveBack";
import { dismiss, isDone, isRunning, isUnread, queue, rowState, tally, useQueue } from "../core/ops/queue";
import { Icon } from "../ui/Icon";
import { Progress } from "./queue/Progress";
import { Report } from "./queue/Report";
import { donePercent, stepsOf } from "./queue/steps";
import "./queueStatus.css";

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
  const unread = isUnread(job);
  // Чем кончилось, не сказал сервер: «не ок» — неправда
  const isUnclear = unread || (bad > 0 && job.rows.filter((r) => isUnsure(job, r)).length === bad);
  const text = isUnclear
    ? t("queue.back.unsure")
    : finished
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
        // Правки, которые возврат ещё не положил в план, есть только здесь
        <button
          type="button"
          className="rs-x"
          aria-label={t("common.hide")}
          title={t(unread ? "queue.back.first" : isRunning(job) ? "queue.back.busy" : "common.hide")}
          disabled={isRunning(job)}
          onClick={dismiss}
        >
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
