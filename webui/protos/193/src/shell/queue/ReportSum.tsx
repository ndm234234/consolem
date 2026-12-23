import type { ReactNode } from "react";
import { drafts, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { doneLines, linksOf, staysOf, sumOf } from "../../core/ops/giveBack";
import { kindOf, rowState, tally, type Job, type JobRow } from "../../core/ops/queue";
import { reasonOf, useGiveBack } from "../../form/useGiveBack";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import "./reportSum.css";

interface Props {
  job: Job;
  /** Сервер ещё может вернуть операцию */
  revertible: boolean;
  busy: boolean;
  canRetry: boolean;
}
/** Над таблицей отчёта: чем всё кончилось и что делать. Всё хорошо — ничего. */
export function ReportSum(props: Props) {
  const kind = kindOf(props.job);
  const { fail, cancel } = tally(props.job);
  if (!(fail + cancel)) return null;
  return kind === "apply" ? <Applied {...props} /> : <Ended job={props.job} />;
}

function Applied({ job, revertible, busy, canRetry }: Props) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const giveBack = useGiveBack();
  const { ok, total, stopped } = sumOf(job);
  const { kept } = tally(job);
  const done = doneLines(linksOf(job));
  const stays = done.filter((l) => staysOf(system, l)).length;
  const n = done.length - stays;
  const { unread, error } = job.back ?? {};
  const mayBack = system.can("revertOperation");
  const canBack = mayBack && revertible && n > 0 && !unread;
  const isLeft = useDrafts((s) => leftInPlan(job, s));
  const isPlan = done.some((l) => l.row.plan);
  const said = [
    stopped
      ? t("queue.sum.stopped", { ok, total })
      : ok
        ? t(job.earlier ? "queue.sum.again" : "queue.sum.part", { ok, total })
        : kept
          ? `${t("queue.accepted", { n: kept })}.`
          : t("queue.sum.none"),
    isLeft && t("queue.sum.left"),
    canRetry && t("queue.sum.retry"),
    unread && t("queue.sum.unread"),
    canBack && t(isPlan ? "queue.sum.backPlan" : "queue.sum.back"),
    canBack && stays > 0 && t("queue.sum.stays", { n: stays }),
    canBack && job.before && t("queue.sum.before", { names: job.before.join(", ") }),
    ok > 0 && mayBack && !unread && !canBack && t(n ? "queue.sum.late" : "queue.sum.noBack"),
    error !== undefined && !unread && t("queue.back.failed", { reason: reasonOf(problemText(error)) }),
  ];
  return (
    <Sum text={said}>
      {(canBack || unread) && (
        <Button small busy={busy} data-tip={busy ? t("queue.back.busy") : undefined} onClick={() => void giveBack(job)}>
          {unread ? t("queue.back.check") : t("queue.return", { n })}
        </Button>
      )}
    </Sum>
  );
}

/** Возврат или удаление прошли не целиком. */
function Ended({ job }: { job: Job }) {
  const t = useT();
  const { ok } = tally(job);
  const total = job.rows.length;
  const said =
    kindOf(job) === "delete"
      ? [
          job.rows.some((r) => r.own?.state === "fail" && r.own.error === undefined)
            ? t("queue.del.unknown")
            : t(ok ? "queue.del.part" : "queue.del.none", { ok, total }),
          t("queue.sum.retry"),
        ]
      : [
          t(ok ? "queue.back.part" : "queue.back.none", { ok, total }),
          job.rows.some((r) => r.plan && rowState(job, r) === "ok") && t("queue.back.inPlan"),
          t("queue.back.rest"),
          ...(job.notes ?? []).map((note) => `${note}.`),
        ];
  return <Sum text={said} />;
}

function Sum({ text, children }: { text: readonly (string | false | undefined)[]; children?: ReactNode }) {
  return (
    <div className="nt bk-warn rep-sum" role="status">
      <Icon name="triangle-alert" />
      <div className="rep-sum-t">
        {text.filter(Boolean).join(" ")}
        {children && <div className="rep-sum-act">{children}</div>}
      </div>
    </div>
  );
}

/** Всё, что не применилось, ждёт в черновике: шаги страниц план снимает до итога, а групповая правка черновика не ведёт. */
function leftInPlan(job: Job, { steps, drafts: edited }: ReturnType<typeof drafts.getState>): boolean {
  const waiting = new Set(Object.values(steps).flat());
  const isLeft = ({ plan, uid }: JobRow) => (plan && "step" in plan ? waiting.has(plan.step) : !!plan && uid in edited);
  const left = job.rows.filter((r) => ["fail", "cancel"].includes(rowState(job, r)));
  return left.length > 0 && left.every(isLeft);
}
