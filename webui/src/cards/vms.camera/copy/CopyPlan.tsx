import { useMemo, useState } from "react";
import { createAction } from "../../../core/api/action";
import { createOperation } from "../../../core/api/gen/contract";
import type { Operation, OperationItemRequest, OperationRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { showRefused, type JobRow } from "../../../core/ops/queue";
import { useJob } from "../../../form/useJob";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import type { CopyStep } from "./useCopySteps";
import { useQueueFree } from "../../../form/useQueueFree";

/** Что изменится у одного объекта. */
export interface CopyRow {
  to: Unit;
  items: OperationItemRequest[];
  gets: readonly CopyStep[];
  misses: readonly string[];
}
interface Props {
  /** Заголовок операции в очереди */
  title: string;
  rows: readonly CopyRow[];
  /** Имя сервера объекта */
  server: (unit: Unit) => string;
  onBack: () => void;
  onClose: () => void;
}
/** План копирования: шаги и скольким объектам. */
export function CopyPlan({ title, rows, server, onBack, onClose }: Props) {
  const t = useT();
  const job = useJob();
  const free = useQueueFree();
  const system = useSystem();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const run = useMemo(() => {
    const params = system.feature("autoRules") ? { autoRules: true } : undefined;
    return createAction<OperationRequest, Operation>((body) => createOperation(body, params));
  }, [system]);
  const items = rows.flatMap((c) => c.items);
  const steps = stepsOf(rows);
  const after = new Map(rows.flatMap((r) => r.gets.map((s) => [s.text, s.after] as const)));
  const skips = byText(rows, (r) => r.misses);
  const ops = [...steps.values()].reduce((sum, list) => sum + list.filter((x) => x.step.skip === undefined).length, 0);
  const skipped = [...steps.values()].reduce(
    (sum, list) => sum + list.filter((x) => x.step.skip !== undefined).length,
    0,
  );
  /** Примечание шага: что ещё произойдёт, у кого такой детектор уже есть, кого пропустим и почему (как в старой) */
  const noteOf = (text: string, list: readonly Got[]) => {
    const who = (part: readonly Got[], of: (s: CopyStep) => string) =>
      part
        .slice(0, 3)
        .map(({ to, step }) => `«${to.name}» — ${of(step)}`)
        .join("; ") + (part.length > 3 ? `; ${t("copy.det.more", { n: part.length - 3 })}` : "");
    const off = list.filter((x) => x.step.skip !== undefined);
    if (list.some((x) => x.step.cut)) return who(off, (s) => s.skip ?? "");
    const also = list.filter((x) => x.step.skip === undefined && x.step.also);
    return [
      after.get(text),
      also.length && t("copy.det.also", { list: who(also, (s) => s.also ?? "") }),
      off.length && t("copy.det.skipped", { list: who(off, (s) => s.skip ?? "") }),
    ]
      .filter(Boolean)
      .join(". ");
  };

  const apply = async () => {
    // Пока смотрели план, началась другая операция — отказ очереди, как в старой (startQueue)
    if (!free("queue.busy")) return;
    setBusy(true);
    let item = 0;
    const report = rows.flatMap(({ to, items: own, gets }): JobRow[] => [
      ...own.map(() => ({
        uid: to.uid,
        name: to.name,
        step: gets
          .filter((s) => s.skip === undefined)
          .map((s) => s.text)
          .join(", "),
        item: item++,
      })),
      // Пропуски — в отчёте с причиной, как в старой
      ...gets.flatMap((s) =>
        s.skip === undefined
          ? []
          : [{ uid: to.uid, name: to.name, step: s.text, left: { state: "skip" as const, reason: s.skip } }],
      ),
    ]);
    const send = async (named: string) => {
      const started = await run({
        items,
        expectedVersions: Object.fromEntries(rows.filter((c) => c.items.length).map(({ to }) => [to.uid, to.version])),
        wait: true,
      });
      job.run(named, started, report).catch((e: unknown) => {
        toast(problemText(e));
      });
    };
    const refuse = (error: unknown) => {
      showRefused(title, report, { error, again: (named) => send(named).catch(refuse) });
    };
    await send(title).catch(refuse);
    onClose();
  };
  return (
    <Dialog
      wide
      title={t("bulk.planTitle", { n: rows.length, steps: steps.size, secs: Math.max(1, Math.round(ops * 0.25)) })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onBack}>{t("common.back")}</Button>
          <Button primary busy={busy} disabled={!ops} onClick={() => void apply()}>
            {t("plan.apply", { n: ops })}
          </Button>
        </>
      }
    >
      <table className="bk-table">
        <thead>
          <tr>
            <th>{t("bulk.col.number")}</th>
            <th>{t("bulk.col.step")}</th>
            <th>{t("bulk.col.objects")}</th>
            <th>{t("bulk.col.server")}</th>
            <th>{t("bulk.col.note")}</th>
          </tr>
        </thead>
        <tbody>
          {[...steps].map(([step, list], i) => {
            const done = list.filter((x) => x.step.skip === undefined).map((x) => x.to);
            return (
              <tr key={step}>
                <td className="bk-num">{i + 1}</td>
                <td>{step}</td>
                <td className="bk-num">
                  {done.length < list.length ? `${done.length} / ${list.length}` : list.length}
                </td>
                <td>{[...new Set(done.map(server))].join(", ") || "—"}</td>
                <td className="bk-note">{noteOf(step, list)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {skipped > 0 && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("copy.det.skippedOps", { n: skipped })}
        </div>
      )}
      {[...skips].map(([reason, list]) => (
        <div className="nt bk-warn" key={reason}>
          <Icon name="triangle-alert" /> {t("bulk.skipped", { n: list.length, reason, names: namesOf(list) })}
        </div>
      ))}
      <p className="sub" style={{ marginBlock: "10px 0" }}>
        {t("bulk.planNote")}
      </p>
    </Dialog>
  );
}
interface Got {
  to: Unit;
  step: CopyStep;
}
/** Шаги плана по тексту: кому и как (пропуск, «ещё один такой»). */
function stepsOf(rows: readonly CopyRow[]) {
  const out = new Map<string, Got[]>();
  for (const { to, gets } of rows)
    for (const step of gets) out.set(step.text, [...(out.get(step.text) ?? []), { to, step }]);
  return out;
}
/** Кому относится каждая строка: «Видео» → камеры. */
function byText(rows: readonly CopyRow[], of: (row: CopyRow) => readonly string[]) {
  const out = new Map<string, Unit[]>();
  for (const row of rows) for (const text of of(row)) out.set(text, [...(out.get(text) ?? []), row.to]);
  return out;
}
const namesOf = (list: readonly Unit[]) =>
  list
    .slice(0, 3)
    .map((u) => u.name)
    .join(", ") + (list.length > 3 ? "…" : "");
