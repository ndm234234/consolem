import type { ReactNode } from "react";
import { drafts, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { isLost } from "../../core/api/lost";
import { doneLines, isUnsure, linksOf, staysOf, sumOf } from "../../core/ops/giveBack";
import { isUnread, kindOf, rowState, tally, type Job, type JobRow } from "../../core/ops/queue";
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
  return kind === "apply" ? <Applied {...props} /> : <Ended job={props.job} busy={props.busy} />;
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
  // Ответ на возврат потерялся: если сервер всё же вернул значения, откатить операцию второй раз уже нельзя. Кнопка
  // остаётся — она найдёт тот откат
  const canBack = mayBack && (revertible || (error !== undefined && isLost(error))) && n > 0;
  const isUnclear = job.refused !== undefined && isLost(job.refused.error);
  const isLeft = useDrafts((s) => leftInPlan(job, s));
  const isPlan = done.some((l) => l.row.plan);
  // Пока итог возврата неизвестен, важен только он
  if (unread)
    return (
      <Sum text={[t("queue.sum.unread")]}>
        <Button small busy={busy} data-tip={busy ? t("queue.back.busy") : undefined} onClick={() => void giveBack(job)}>
          {t("queue.back.check")}
        </Button>
      </Sum>
    );
  const said = [
    stopped
      ? t("queue.sum.stopped", { ok, total })
      : ok
        ? t(job.earlier ? "queue.sum.again" : "queue.sum.part", { ok, total })
        : kept
          ? `${t("queue.accepted", { n: kept })}.`
          : t(isUnclear ? "queue.sum.unsure" : job.before ? "queue.sum.refused" : "queue.sum.none"),
    isLeft && t(ok || kept ? "queue.sum.left" : "queue.sum.leftAll"),
    canRetry && t(isUnclear ? "queue.sum.check" : "queue.sum.retry"),
    canBack && t(isPlan ? "queue.sum.backPlan" : "queue.sum.back"),
    canBack && stays > 0 && t("queue.sum.stays", { n: stays }),
    (canBack || !ok) &&
      job.before &&
      t(canBack ? "queue.sum.before" : "queue.sum.beforeDone", {
        names: job.before.map((name) => t("plan.named", { name })).join(", "),
      }),
    ok > 0 && mayBack && !canBack && t(n ? "queue.sum.late" : "queue.sum.noBack"),
    error !== undefined && t("queue.back.failed", { reason: reasonOf(problemText(error)) }),
  ];
  return (
    <Sum text={said}>
      {canBack && (
        <Button small busy={busy} data-tip={busy ? t("queue.back.busy") : undefined} onClick={() => void giveBack(job)}>
          {t("queue.return", { n })}
        </Button>
      )}
    </Sum>
  );
}

/** Возврат или удаление прошли не целиком. */
function Ended({ job, busy }: Pick<Props, "job" | "busy">) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const giveBack = useGiveBack();
  const { ok, fail, cancel } = tally(job);
  const total = job.rows.length;
  const unsure = job.rows.filter((r) => isUnsure(job, r)).length;
  if (kindOf(job) === "delete") {
    const isKnown = fail + cancel > unsure;
    const said = [
      unsure > 0 && t("queue.del.unknown", { n: unsure }),
      isKnown && t(ok ? "queue.del.part" : unsure ? "queue.del.some" : "queue.del.none", { ok, total }),
      isKnown && t("queue.sum.retry"),
    ];
    return <Sum text={said} />;
  }
  // Возврат остановился на середине: из этого же отчёта его продолжают
  const { rest, back } = job;
  const from = rest && { ...rest, back: back ?? rest.back };
  const left = from ? linksOf(from).filter((l) => !from.back?.made.get(l.operation.id)?.rows) : [];
  const n = doneLines(left).filter((l) => !staysOf(system, l)).length;
  const unread = isUnread(job);
  const said = unread
    ? [t("queue.sum.unread")]
    : [
        t(ok ? "queue.back.part" : "queue.back.none", { ok, total }),
        job.rows.some((r) => r.plan && rowState(job, r) === "ok") && t("queue.back.inPlan"),
        fail + cancel > unsure && t("queue.back.rest"),
        unsure > 0 && t("queue.back.unknown", { n: unsure }),
        ...(job.notes ?? []).map((note) => `${note}.`),
        back?.error !== undefined && t("queue.back.failed", { reason: reasonOf(problemText(back.error)) }),
        n > 0 && t("queue.back.more"),
      ];
  return (
    <Sum text={said}>
      {from && (n > 0 || unread) && (
        <Button
          small
          busy={busy}
          data-tip={busy ? t("queue.back.busy") : undefined}
          onClick={() => void giveBack(from, job)}
        >
          {unread ? t("queue.back.check") : t("queue.back.goOn", { n })}
        </Button>
      )}
    </Sum>
  );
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
