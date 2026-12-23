import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getOperation } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { anySending, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useRefusalText } from "../../core/i18n/useRefusalText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nav, useNav } from "../../core/nav/nav";
import { pagePlace } from "../../core/nav/rulesPage";
import { nodePlace } from "../../core/nav/usualTab";
import { isUnsure, linksOf, staysOf } from "../../core/ops/giveBack";
import { itemOf, kindOf, rowState, tally, type Job, type JobRow, type RowState } from "../../core/ops/queue";
import { unitsByIds } from "../../core/units/lists";
import { useNames } from "../../form/RefField";
import { useVolumeRefusal } from "../../form/storage/useVolumeRefusal";
import { useJob } from "../../form/useJob";
import { useMark } from "../../tree/selection";
import { useShowAll } from "../../tree/useReveal";
import { Button } from "../../ui/Button";
import { csv, saveCsv } from "../../ui/csv";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { ReportRules } from "./ReportRules";
import { ReportSum } from "./ReportSum";

/** unsure — сервер не сказал, чем кончилась строка (isUnsure) */
type Filter = "all" | "bad" | "unsure" | "skip" | "kept" | "ok";
const FILTERS: readonly Filter[] = ["all", "bad", "unsure", "skip", "kept", "ok"];
/** Фильтры, которых без своих строк нет */
const RARE = new Set<Filter>(["unsure", "kept"]);
const BAD = new Set<RowState | "unsure">(["fail", "cancel", "excl"]);
const fits = (filter: Filter, state: RowState | "unsure") =>
  filter === "all" || (filter === "bad" ? BAD.has(state) : state === filter);

/** Слова отчёта: о применении, о возврате, об удалении. */
const WORDS = {
  apply: { title: "queue.reportTitle", bad: "queue.reportBad", ok: "queue.filter.ok", no: "queue.filter.bad" },
  return: { title: "queue.back.title", bad: "queue.back.bad", ok: "queue.back.filter.ok", no: "queue.back.filter.bad" },
  delete: { title: "queue.del.title", bad: "queue.del.bad", ok: "queue.del.filter.ok", no: "queue.del.filter.bad" },
} as const;
const RESULTS = {
  apply: { ok: "queue.result.ok", fail: "queue.result.fail" },
  return: { ok: "queue.back.ok", fail: "queue.back.fail" },
  delete: { ok: "queue.del.ok", fail: "queue.del.fail" },
} as const;

const NO_ANSWER = {
  apply: "queue.sum.noAnswer",
  return: "queue.back.noAnswer",
  delete: "queue.del.noAnswer",
} as const;

/** У правила и у настройки всей системы объекта в дереве нет */
const isUnit = (row: JobRow) => !row.rule && !row.system;

/** Отчёт законченной операции: что стало с каждым объектом. */
export function Report({ job, onClose }: { job: Job; onClose: () => void }) {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const problemText = useProblemText();
  const refusalText = useRefusalText();
  const volumeRefusal = useVolumeRefusal();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const mark = useMark();
  const showAll = useShowAll();
  const { retry } = useJob();
  const kind = kindOf(job);
  const words = WORDS[kind];
  const { ok, kept, fail, cancel, skip, excl } = tally(job);
  // У возврата «не возвращено» — и то, что остановили
  const stateOf = (row: JobRow) => (isUnsure(job, row) ? "unsure" : rowState(job, row));
  const unsure = job.rows.filter((r) => isUnsure(job, r)).length;
  const bad = (kind === "apply" ? fail : fail + cancel) - unsure;
  const revertible = useRevertible(job);
  // Пока итог пишется в черновик, возврат ждёт
  const settling = useDrafts((s) =>
    anySending(
      s.sending,
      job.operation.items.map((i) => i.targetId),
    ),
  );
  const isBusy = job.busy !== undefined || settling;
  const [filter, setFilter] = useState<Filter>(bad ? "bad" : unsure ? "unsure" : "all");
  const about = useAbout(job.rows.filter(isUnit));
  const rows = job.rows.filter((r) => fits(filter, stateOf(r)));
  const why = (row: JobRow) => {
    const item = itemOf(job, row);
    const { code, params } = item ?? {};
    if (row.left) return row.left.reason;
    if (row.stays) return t(`queue.stays.${row.stays}`);
    if (isUnsure(job, row)) return t(NO_ANSWER[kind]);
    if (kind === "return" && rowState(job, row) === "fail") {
      const error = row.own ? row.own.error : item;
      return codeOf(error) === "VERSION_MISMATCH" ? t("queue.back.changed") : refusalText(error);
    }
    if (row.own?.error !== undefined) return refusalText(row.own.error);
    if (row.own?.note !== undefined) return row.own.note;
    if (rowState(job, row) === "cancel") return t("queue.why.cancel");
    if (job.refused) return problemText(job.refused.error);
    if (rowState(job, row) === "ok") {
      const stays = kind === "apply" && fail + cancel > 0 && can("revertOperation") && staysOf(system, { row, item });
      return stays ? t(`queue.stays.${stays}`) : "";
    }
    if (rowState(job, row) === "kept") return t("problem.SERVER_OFFLINE.kept");
    const refusal = { code: code ?? "", ...(params && { params }) };
    return volumeRefusal(row.sent?.item.createUnit, refusal) ?? (code ? problemText(refusal) : "");
  };
  const left = skip + excl;
  const title = [
    t(words.title, { title: job.title, n: ok }),
    kept > 0 && t("queue.reportKept", { n: kept }),
    bad > 0 && t(words.bad, { n: bad }),
    unsure > 0 && t("queue.reportUnsure", { n: unsure }),
    left > 0 && t("queue.reportLeft", { n: left }),
  ];
  /** Объект строки есть в дереве. Имя удалённого — просто слова: открывать нечего. */
  const isThere = (row: JobRow) => isUnit(row) && !(kind === "delete" && rowState(job, row) === "ok");
  const showInTree = () => {
    const uids = [...new Set(rows.filter(isThere).map((r) => r.uid))];
    const [first] = uids;
    onClose();
    if (first === undefined) return;
    go(nodePlace(place, first), { link: true });
    mark(uids, true, { fresh: true, checking: true, shownAt: nav.getState().place });
    void showAll(uids);
  };
  // Итог возврата неизвестен: повтор пошёл бы поверх него
  const canRetry =
    !!job.repeat || !!job.refused || (kind === "apply" && !job.back?.unread && can("retryFailedOperation"));
  const save = () => {
    const head = ["plan.object", "bulk.col.server", "bulk.col.step", "queue.col.result", "queue.col.details"] as const;
    saveCsv(
      "otchet.csv",
      csv(
        [
          head.map((key) => t(key)),
          ...rows.map((r) => [about(r).name, isUnit(r) ? about(r).server : "", r.step, stateOf(r), why(r)]),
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
          {fail > 0 && canRetry && (
            <Button
              busy={isBusy}
              data-tip={isBusy ? t("queue.back.busy") : undefined}
              onClick={() => void (job.repeat ? job.repeat() : retry(job))}
            >
              {t("queue.retry", { n: fail })}
            </Button>
          )}
          <Button disabled={!rows.some(isThere)} onClick={showInTree}>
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
      <ReportSum job={job} revertible={revertible} busy={isBusy} canRetry={fail > 0 && canRetry} />
      <div className="bk-chips">
        {FILTERS.filter((id) => !RARE.has(id) || filter === id || job.rows.some((r) => fits(id, stateOf(r)))).map(
          (id) => (
            <button
              key={id}
              type="button"
              className={id === filter ? "stchip on" : "stchip"}
              aria-pressed={id === filter}
              onClick={() => setFilter(id)}
            >
              <span className="stchip-lab">
                {t(id === "ok" ? words.ok : id === "bad" ? words.no : `queue.filter.${id}`)}
              </span>
              <span className="stchip-cnt">{job.rows.filter((r) => fits(id, stateOf(r))).length}</span>
            </button>
          ),
        )}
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
                  {(row.rule && !row.rule.id) || (isUnit(row) && !isThere(row)) ? (
                    row.name
                  ) : (
                    <button
                      type="button"
                      className="lk"
                      style={{ textAlign: "start" }}
                      onClick={() => {
                        onClose();
                        go(
                          row.system ??
                            (row.rule?.id ? pagePlace({ type: "rule", id: row.rule.id }) : nodePlace(place, row.uid)),
                          { link: true },
                        );
                      }}
                    >
                      {about(row).name}
                    </button>
                  )}
                  <div className="bk-hint">{row.rule ? t("queue.ruleRow") : row.system ? "" : about(row).server}</div>
                </td>
                <td>{row.step}</td>
                <td>
                  <Result state={stateOf(row)} words={RESULTS[kind]} />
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

const LOOK: Partial<Record<RowState | "unsure", "bk-ok" | "bk-bad">> = { ok: "bk-ok", fail: "bk-bad", excl: "bk-bad" };
function Result({ state, words }: { state: RowState | "unsure"; words: (typeof RESULTS)[keyof typeof RESULTS] }) {
  const t = useT();
  const look = LOOK[state];
  return (
    <span className={`rep-res ${look ?? "bk-skip"}`}>
      {look ? <Icon name={state === "ok" ? "check" : "x"} size={12} /> : "—"}{" "}
      {t(state === "ok" || state === "fail" ? words[state] : `queue.result.${state}`)}
    </span>
  );
}

const codeOf = (error: unknown) => {
  const from = error instanceof ApiError ? error.problem : error;
  return typeof from === "object" && from !== null && "code" in from ? from.code : undefined;
};

/** Сервер ещё может вернуть выполненное. Отчёт открывают и позже, а возврат живёт до следующей операции. */
function useRevertible(job: Job): boolean {
  const { can } = useSystem();
  const last = linksOf(job).find((l) => l.operation.items.some((i) => i.state === "ok"))?.operation;
  const id = last?.id ?? "";
  const { data } = useQuery({
    queryKey: ["operation", id],
    enabled: id !== "" && kindOf(job) === "apply" && !job.busy && can("getOperation"),
    staleTime: 0,
    gcTime: 0,
    queryFn: () => getOperation(id),
  });
  // Возвращать на сервере нечего: остаются шаги после операции, их отменяет сама консоль
  return last ? (data ?? last).revertible : true;
}

/** Имя с коротким номером и сервер объекта, какие они сейчас. */
function useAbout(rows: readonly JobRow[]) {
  const t = useT();
  const system = useSystem();
  const uids = [...new Set(rows.map((r) => r.uid))];
  const units = useQuery({
    queryKey: ["units", "report", uids],
    staleTime: 0,
    queryFn: async () => new Map((await unitsByIds(uids, system.limits.idsMax)).map((u) => [u.uid, u])),
  }).data;
  const serverOf = (uid: string) => units?.get(uid)?.properties["serverId"];
  const servers = useNames([...new Set(uids.map(serverOf))].filter((x) => typeof x === "string"));
  return ({ uid, name }: JobRow) => {
    const unit = units?.get(uid);
    const short = unit?.properties["short"];
    const number = typeof short === "string" || typeof short === "number" ? `${short}. ` : "";
    const server = serverOf(uid);
    // Домен стоит над серверами: своего сервера у него нет
    const isDomain = unit !== undefined && isOf(system, unit.kind, "core.domain/1");
    return {
      name: unit ? number.replace(/^\. $/, "") + unit.name : name,
      // Объекта уже нет — нет и сервера, о котором сказать
      server: !unit || isDomain ? "" : (typeof server === "string" && servers.get(server)) || t("contents.noServer"),
    };
  };
}
