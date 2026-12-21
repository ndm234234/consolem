import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nav, useNav } from "../../core/nav/nav";
import { pagePlace } from "../../core/nav/rulesPage";
import { nodePlace } from "../../core/nav/usualTab";
import { itemOf, rowState, tally, type Job, type JobRow, type RowState } from "../../core/ops/queue";
import { unitsByIds } from "../../core/units/lists";
import { useNames } from "../../form/RefField";
import { useJob } from "../../form/useJob";
import { useMark } from "../../tree/selection";
import { useShowAll } from "../../tree/useReveal";
import { Button } from "../../ui/Button";
import { csv, saveCsv } from "../../ui/csv";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { ReportRules } from "./ReportRules";

type Filter = "all" | "bad" | "skip" | "kept" | "ok";
const FILTERS: readonly Filter[] = ["all", "bad", "skip", "kept", "ok"];
const BAD = new Set<RowState>(["fail", "cancel", "excl"]);
const fits = (filter: Filter, state: RowState) =>
  filter === "all" || (filter === "bad" ? BAD.has(state) : state === filter);

/** Отчёт законченной операции: что стало с каждым объектом. */
export function Report({ job, onClose }: { job: Job; onClose: () => void }) {
  const t = useT();
  const { can } = useSystem();
  const problemText = useProblemText();
  const word = useWord();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const showAll = useShowAll();
  const { retry } = useJob();
  const { ok, kept, fail, skip, excl } = tally(job);
  const [filter, setFilter] = useState<Filter>(fail ? "bad" : "all");
  const about = useAbout(job.rows.filter((r) => !r.rule));
  const rows = job.rows.filter((r) => fits(filter, rowState(job, r)));
  const why = (row: JobRow) => {
    const { code, params } = itemOf(job, row) ?? {};
    if (row.left) return row.left.reason;
    if (row.own?.error !== undefined) {
      const issue = issueOf(row.own.error);
      return issue
        ? t("queue.ruleRefused", { reason: word(`rules.issue.${issue}`, t("rules.issue.other", { code: issue })) })
        : problemText(row.own.error);
    }
    if (rowState(job, row) === "cancel") return t("queue.why.cancel");
    if (job.refused) return problemText(job.refused.error);
    if (rowState(job, row) === "ok") return "";
    if (rowState(job, row) === "kept") return t("problem.SERVER_OFFLINE.kept");
    return code ? problemText({ code, ...(params && { params }) }) : "";
  };
  const left = skip + excl;
  const title = [
    t("queue.reportTitle", { title: job.title, n: ok }),
    kept > 0 && t("queue.reportKept", { n: kept }),
    fail > 0 && t("queue.reportBad", { n: fail }),
    left > 0 && t("queue.reportLeft", { n: left }),
  ];
  const showInTree = () => {
    const uids = [...new Set(rows.filter((r) => !r.rule).map((r) => r.uid))];
    const [first] = uids;
    onClose();
    if (first === undefined) return;
    go(nodePlace(place, first), { link: true });
    mark(uids, true, { fresh: true, checking: true, shownAt: nav.getState().place });
    void showAll(uids);
  };
  const save = () => {
    const head = ["plan.object", "bulk.col.server", "bulk.col.step", "queue.col.result", "queue.col.details"] as const;
    saveCsv(
      "otchet.csv",
      csv(
        [
          head.map((key) => t(key)),
          ...rows.map((r) => [about(r).name, r.rule ? "" : about(r).server, r.step, rowState(job, r), why(r)]),
        ],
        ";",
      ),
    );
  };
  return (
    <Dialog
      wide
      title={title.filter(Boolean).join(" · ")}
      onClose={onClose}
      foot={
        <>
          {fail > 0 && (job.refused ?? can("retryFailedOperation")) && (
            <Button onClick={() => void retry(job)}>{t("queue.retry", { n: fail })}</Button>
          )}
          <Button disabled={rows.every((r) => r.rule)} onClick={showInTree}>
            {t("queue.inTree")}
          </Button>
          <Button onClick={save}>{t("queue.csv")}</Button>
          <span className="tfoot-gap" />
          <Button primary onClick={onClose}>
            {t("common.close")}
          </Button>
        </>
      }
    >
      <div className="bk-chips">
        {FILTERS.filter((id) => id !== "kept" || kept > 0 || filter === id).map((id) => (
          <button
            key={id}
            type="button"
            className={id === filter ? "stchip on" : "stchip"}
            aria-pressed={id === filter}
            onClick={() => setFilter(id)}
          >
            <span className="stchip-lab">{t(`queue.filter.${id}`)}</span>
            <span className="stchip-cnt">{job.rows.filter((r) => fits(id, rowState(job, r))).length}</span>
          </button>
        ))}
      </div>
      <div className="bk-tbl-wrap">
        <table className="bk-table">
          <thead>
            <tr>
              <th>{t("plan.object")}</th>
              <th>{t("bulk.col.step")}</th>
              <th>{t("queue.col.result")}</th>
              <th>{t("queue.col.details")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td>
                  {row.rule && !row.rule.id ? (
                    row.name
                  ) : (
                    <button
                      type="button"
                      className="lk"
                      style={{ textAlign: "start" }}
                      onClick={() => {
                        onClose();
                        go(row.rule?.id ? pagePlace({ type: "rule", id: row.rule.id }) : nodePlace(place, row.uid), {
                          link: true,
                        });
                      }}
                    >
                      {about(row).name}
                    </button>
                  )}
                  <div className="bk-hint">{row.rule ? t("queue.ruleRow") : about(row).server}</div>
                </td>
                <td>{row.step}</td>
                <td>
                  <Result state={rowState(job, row)} />
                </td>
                <td className="bk-note">{why(row)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="empty">
                  {t("queue.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ReportRules items={job.operation.items} onOpen={onClose} />
    </Dialog>
  );
}

/** Что не так с правилом — код проверки из отказа сервера. */
function issueOf(error: unknown): string | undefined {
  const issue = error instanceof ApiError ? error.problem?.params?.["issue"] : undefined;
  return typeof issue === "object" && issue && "code" in issue && typeof issue.code === "string"
    ? issue.code
    : undefined;
}

const LOOK: Partial<Record<RowState, "bk-ok" | "bk-bad">> = { ok: "bk-ok", fail: "bk-bad", excl: "bk-bad" };
function Result({ state }: { state: RowState }) {
  const t = useT();
  const look = LOOK[state];
  return (
    <span className={look ?? "bk-skip"}>
      {look ? <Icon name={state === "ok" ? "check" : "x"} size={12} /> : "—"} {t(`queue.result.${state}`)}
    </span>
  );
}

/** Имя с коротким номером и сервер объекта, какие они сейчас. */
function useAbout(rows: readonly JobRow[]) {
  const t = useT();
  const { limits } = useSystem();
  const uids = [...new Set(rows.map((r) => r.uid))];
  const units = useQuery({
    queryKey: ["units", "report", uids],
    staleTime: 0,
    queryFn: async () => new Map((await unitsByIds(uids, limits.idsMax)).map((u) => [u.uid, u])),
  }).data;
  const serverOf = (uid: string) => units?.get(uid)?.properties["serverId"];
  const servers = useNames([...new Set(uids.map(serverOf))].filter((x) => typeof x === "string"));
  return ({ uid, name }: JobRow) => {
    const unit = units?.get(uid);
    const short = unit?.properties["short"];
    const number = typeof short === "string" || typeof short === "number" ? `${short}. ` : "";
    const server = serverOf(uid);
    return {
      name: unit ? number.replace(/^\. $/, "") + unit.name : name,
      server: !units ? "" : (typeof server === "string" && servers.get(server)) || t("contents.noServer"),
    };
  };
}
