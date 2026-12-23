import { useQueryClient } from "@tanstack/react-query";
import { listOperations, revertOperation } from "../core/api/gen/contract";
import type { Operation } from "../core/api/gen/contract.schemas";
import { ApiError } from "../core/api/problem";
import { anySending, drafts } from "../core/draft/drafts";
import { putBack } from "../core/draft/putBack";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import { backRow, backState, linksOf, revertedBy, staysOf, type Link } from "../core/ops/giveBack";
import {
  dismiss,
  isRunning,
  queue,
  tally,
  untilDone,
  updateJob,
  type Back,
  type Job,
  type JobRow,
} from "../core/ops/queue";
import { unitsByIds } from "../core/units/lists";
import { toast } from "../ui/toasts";
import { useShowReport } from "./useShowReport";

/** «Вернуть выполненное» из отчёта: сервер возвращает прежние значения, а правки плана — снова в плане. */
export function useGiveBack() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const showReport = useShowReport();

  /** Начать откат. Ответ потерялся, или откат уже был — найти его среди операций: второго сервер не сделает. */
  const start = async (id: string): Promise<Operation> => {
    try {
      return await revertOperation(id);
    } catch (e) {
      const isLost = e instanceof ApiError && (e.status === 0 || e.problem?.params?.["reason"] === "reverted");
      const list = isLost && system.can("listOperations") ? await listOperations().catch(() => null) : null;
      const found = list?.items.find((o) => o.revertOf === id);
      if (found) return found;
      throw e;
    }
  };
  /** Итог отката строками; затем шаги после операции — своими обратными запросами, от последнего к первому. */
  const rowsOf = async ({ operation, lines }: Link, back: Operation | undefined): Promise<JobRow[]> => {
    const items = back && revertedBy(operation, back);
    const done = lines.filter((l) => l.state === "ok");
    const undone = new Map<JobRow, NonNullable<JobRow["own"]>>();
    for (const { row } of done.toReversed()) {
      if (!row.own?.undo) continue;
      try {
        await row.own.undo();
        undone.set(row, { state: "ok" });
      } catch (error) {
        undone.set(row, { state: "fail", error });
      }
    }
    return done.map((line) => {
      const stays = staysOf(system, line);
      const { row, item } = line;
      const own = row.own
        ? (undone.get(row) ?? { state: "fail" as const })
        : backState(stays === "later" || !item ? undefined : items?.get(item.index));
      return backRow(line, own, stays);
    });
  };

  return async (job: Job) => {
    const { id } = job.operation;
    if (isRunning(queue.getState().job)) return;
    const say = (busy: Job["busy"], back: Back) => updateJob(id, (now) => ({ ...now, busy, back }));
    const made = new Map(job.back?.made);
    say("return", { made });
    const all = linksOf(job);
    // Повтор, в котором не прошло ничего, возвращать не нужно
    const links = all.filter((l) => l.lines.some((x) => x.state === "ok"));
    // План ещё пишет итог операции в черновик: он снял бы правку, которую возврат только что положил
    await settled(job.operation.items.map((i) => i.targetId));
    const reads: Operation[] = [];
    let stop: { error: unknown; unread: boolean } | null = null;
    for (const link of links) {
      const { operation } = link;
      if (made.get(operation.id)?.rows) continue;
      let back = made.get(operation.id)?.operation;
      try {
        if (operation.items.some((i) => i.state === "ok")) {
          back ??= await start(operation.id);
          made.set(operation.id, { operation: back });
          back = await untilDone(back);
          reads.push(back);
        }
        made.set(operation.id, { ...(back && { operation: back }), rows: await rowsOf(link, back) });
      } catch (error) {
        stop = { error, unread: back !== undefined };
        break;
      }
    }
    if (![...made.values()].some((m) => m.rows) && stop && !stop.unread) {
      // Сервер откатывать не стал, ничего не изменилось: отчёт остаётся и называет причину
      say(undefined, { made, error: stop.error });
      toast(t("queue.back.failed", { reason: reasonOf(problemText(stop.error)) }));
      void client.invalidateQueries({ queryKey: ["operation"] });
      return;
    }

    const back = links.flatMap((l) => made.get(l.operation.id)?.rows ?? []);
    const lines = all.flatMap((l) => l.lines);
    const passed = new Set(lines.flatMap(({ row, state }) => (state === "ok" && row.plan ? [row.plan] : [])));
    // Неудачные шаги страниц план снял ещё до итога
    const failed = lines.flatMap(({ row, state }) =>
      (state === "fail" || state === "cancel") && row.plan && "step" in row.plan && !row.own && !passed.has(row.plan)
        ? [row.plan]
        : [],
    );
    const returned = back.flatMap((r) => (r.own?.state === "ok" && r.plan ? [r.plan] : []));
    const lost = await putBack(client, [...returned, ...failed], (uids) => unitsByIds(uids, system.limits.idsMax));
    for (const key of ["unit", "units", "tree", "rules", "operation"])
      void client.invalidateQueries({ queryKey: [key] });
    if (stop?.unread) {
      say(undefined, { made, unread: true, error: stop.error });
      toast(t("queue.back.unread"));
      return;
    }

    // Откат более ранней операции сервер не начал: её строки остались применёнными
    const kept = links.flatMap((l) =>
      made.get(l.operation.id)?.rows
        ? []
        : l.lines
            .filter((x) => x.state === "ok")
            .map((x) => backRow(x, { state: "fail", error: stop?.error }, staysOf(system, x))),
    );
    const rows = merged([...back, ...kept]);
    const n = rows.filter((r) => r.own?.state === "ok").length;
    const waits = tally(job).kept;
    const notes = [
      lost.length > 0 && t("queue.back.lost", { names: lost.join(", ") }),
      job.before?.length && t("queue.back.before", { names: job.before.join(", ") }),
      waits > 0 && t("queue.accepted", { n: waits }),
    ].filter((x) => typeof x === "string");
    const mine = queue.getState().job?.operation.id === id;
    say(undefined, { made });
    const last = reads.at(-1) ?? [...made.values()].findLast((m) => m.operation)?.operation ?? job.operation;
    const report = (said: string) => {
      const operation = { ...last, items: reads.flatMap((o) => o.items) };
      showReport({ kind: "return", title: job.title, operation, rows, notes }, said);
    };
    if (n === rows.length) {
      if (mine) dismiss();
      const isWhole = rows.some((r) => r.plan) && !notes.length;
      const said = [t(isWhole ? "queue.back.donePlan" : "queue.reverted", { n }), ...notes].join(". ");
      // Окно закрылось: с кнопкой итог держится дольше, и что вернулось, показывает отчёт
      toast(said, { label: t("queue.report"), run: () => report(said) });
      return;
    }
    report(t("queue.back.part", { ok: n, total: rows.length }));
  };
}

/** Одна строка у шага, который повтор доделал: не вернулась хоть одна его часть — не вернулся и он. */
function merged(rows: readonly JobRow[]): JobRow[] {
  const out = new Map<string, JobRow>();
  rows.forEach((row, i) => {
    const key = row.sent || !row.rule ? String(i) : JSON.stringify([row.step, row.name]);
    const was = out.get(key);
    if (!was || was.own?.state === "ok") out.set(key, row);
  });
  return [...out.values()];
}
const settled = (uids: readonly string[]) =>
  new Promise<void>((done) => {
    if (!anySending(drafts.getState().sending, uids)) {
      done();
      return;
    }
    const off = drafts.subscribe(({ sending }) => {
      if (anySending(sending, uids)) return;
      off();
      done();
    });
  });
/** Причина внутри фразы: точку ставит фраза. */
export const reasonOf = (text: string) => text.replace(/[.\s]+$/, "");
