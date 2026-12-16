import { useKeptQuery } from "../../core/kept";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getOperation, listOperations, redoOperation, revertOperation } from "../../core/api/gen/contract";
import type { Operation } from "../../core/api/gen/contract.schemas";
import { countsOf } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { track } from "../../core/ops/queue";
import { useLive } from "../../core/units/Live";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { toast } from "../../ui/toasts";
import { actionsOf } from "./chain";
import { useObjects } from "./queries";
import { useTime } from "./useTime";
import { useNamesOf } from "./words";

const KEY = ["journal", "operations"];

/** Групповые и одиночные правки: отменить, повторить. */
export function Operations() {
  const t = useT();
  const problem = useProblemText();
  const client = useQueryClient();
  const text = useText();
  const { kinds } = useSystem();
  const { listen } = useLive();
  const { data, error } = useQuery({ queryKey: KEY, staleTime: 0, queryFn: () => listOperations() });
  const [q, setQ] = useKeptQuery("log:ops");
  const list = data?.items ?? [];
  const names = useNamesOf(useObjects(list.flatMap((op) => op.items.flatMap((x) => (x.kind ? [] : x.targetId)))));
  useEffect(
    () =>
      listen((m) => {
        if (m.type === "operation.finished") void client.invalidateQueries({ queryKey: KEY });
      }),
    [client, listen],
  );
  // У шага команды вида объекта нет: его называет вид
  const title = (op: Operation) => {
    const all = [
      ...new Set(op.items.map((x) => (x.kind ? text(kinds.get(x.kind)?.label) || x.kind : names.object(x.targetId)))),
    ];
    return all.slice(0, 3).join(", ") + (all.length > 3 ? ` … ${String(all.length)}` : "");
  };
  const shown = list.filter((op) => title(op).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="hd">
        <div className="cr">{t("rail.journal")}</div>
        <div className="hd-act">
          <h1 className="hd-ti">
            <span className="hd-ic">
              <Icon name="scroll-text" />
            </span>
            {t("log.ops")}
          </h1>
        </div>
        <p className="sub">{t("log.opsHint")}</p>
      </div>
      <div className="sc">
        <div className="card">
          <div className="ch">{t("log.ops")}</div>
          <div className="cb">
            {list.length ? (
              <>
                {" "}
                <input
                  type="search"
                  placeholder={t("log.opsFind")}
                  aria-label={t("log.opsFind")}
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                  }}
                />
                <table>
                  <thead>
                    <tr>
                      <th>{t("log.time")}</th>
                      <th>{t("log.who")}</th>
                      <th>{t("log.opType")}</th>
                      <th>{t("log.opWhat")}</th>
                      <th>{t("log.opResult")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((op) => (
                      <Row
                        key={op.id}
                        op={op}
                        all={list}
                        title={title(op)}
                        q={q}
                        actor={names.actor(op.actor ?? "—")}
                      />
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <p className="sub">{error ? problem(error) : t(data ? "log.opsEmpty" : "common.loading")}</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

interface RowProps {
  op: Operation;
  all: readonly Operation[];
  title: string;
  q: string;
  actor: string;
}
function Row({ op, all, title, q, actor }: RowProps) {
  const t = useT();
  const time = useTime();
  const { can } = useSystem();
  const { undo, redo } = actionsOf(op, all);
  const { ok, kept, failed } = countsOf(op);
  const type = op.revertOf !== null ? "revert" : op.redoOf !== null ? "redo" : op.single ? "single" : "group";
  const revert = useRun((id) => revertOperation(id), "log.returned");
  const again = useRun((id) => redoOperation(id), "log.repeated");
  return (
    <tr>
      <td>{time.short(Date.parse(op.finishedAt ?? op.createdAt))}</td>
      <td>{actor}</td>
      <td>{t(`log.op.${type}`)}</td>
      <td>
        <Marked text={title} q={q} />
      </td>
      <td>
        {[String(ok), kept > 0 && t("queue.reportKept", { n: kept }), failed > 0 && t("log.failed", { n: failed })]
          .filter(Boolean)
          .join(" · ")}
      </td>
      <td>
        {undo && can("revertOperation") && (
          <Button
            small
            busy={revert.isPending}
            onClick={() => {
              revert.mutate(undo.id);
            }}
          >
            {t("common.undo")}
          </Button>
        )}
        {redo && can("redoOperation") && (
          <Button
            small
            busy={again.isPending}
            onClick={() => {
              again.mutate(redo.id);
            }}
          >
            {t("common.retry")}
          </Button>
        )}
      </td>
    </tr>
  );
}

function useRun(start: (id: string) => Promise<Operation>, done: "log.returned" | "log.repeated") {
  const t = useT();
  const problem = useProblemText();
  const client = useQueryClient();
  const { can } = useSystem();
  return useMutation({
    mutationFn: async (id: string) => {
      const op = await track(t("log.ops"), await start(id));
      // Причину отказа говорит первый шаг, который не выполнен
      const counts = countsOf(op.failed && can("getOperation") ? await getOperation(op.id) : op);
      return { ...counts, why: counts.bad?.code ? problem(counts.bad) : "" };
    },
    onSuccess: ({ ok, kept, failed, why }) => {
      const text = t(done, { n: ok });
      const said = failed
        ? `${text} · ${t("log.failed", { n: failed })}${why && ` — ${why}`}`
        : (ok > 0 || !kept) && text;
      toast([said, kept > 0 && t("queue.accepted", { n: kept })].filter(Boolean).join(". "));
    },
    onError: (e) => {
      toast(problem(e));
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: KEY });
      // Откат мог вернуть прежнее имя
      void client.invalidateQueries({ queryKey: ["units", "journal"] });
    },
  });
}
