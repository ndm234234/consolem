import { useState } from "react";
import type { OperationItemRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { JobRow } from "../../../core/ops/queue";
import { useOperationJob } from "../../../form/useOperationJob";
import { Button } from "../../../ui/Button";
import { PlanFrame } from "../../../form/PlanFrame";
import { Icon } from "../../../ui/Icon";
import type { CopyStep } from "./useCopySteps";
import { useQueueFree } from "../../../form/useQueueFree";

/** Что изменится у одного объекта. */
export interface CopyRow {
  to: Unit;
  items: OperationItemRequest[];
  gets: readonly CopyStep[];
  /** Чего объект не получит: группа словами и причина */
  misses: readonly Miss[];
}
export interface Miss {
  step: string;
  why: string;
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
  const send = useOperationJob();
  const free = useQueueFree();
  const [busy, setBusy] = useState(false);
  const items = rows.flatMap((c) => c.items);
  const steps = stepsOf(rows);
  const after = new Map(rows.flatMap((r) => r.gets.map((s) => [s.text, s.after] as const)));
  const skips = byText(rows, (r) => r.misses.map((m) => m.why));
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
    const report = rows.flatMap(({ to, items: own, gets, misses }): JobRow[] => [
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
      // Чего камера не получит из отмеченного — тоже пропуск с причиной, как в плане
      ...misses.map(({ step, why }) => ({
        uid: to.uid,
        name: to.name,
        step,
        left: { state: "skip" as const, reason: why },
      })),
    ]);
    await send(
      title,
      items,
      rows.filter((c) => c.items.length).map(({ to }) => to),
      report,
    );
    onClose();
  };
  return (
    <PlanFrame
      title={t("bulk.planTitle", { n: rows.length, steps: steps.size, secs: Math.max(1, Math.round(ops * 0.25)) })}
      onClose={onClose}
      busy={busy}
      foot={
        <>
          <Button disabled={busy} onClick={onBack}>
            {t("common.back")}
          </Button>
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
          <Icon name="triangle-alert" /> {t("copy.missedPlan", { n: list.length, reason, names: namesOf(list) })}
        </div>
      ))}
      <p className="sub" style={{ marginBlock: "10px 0" }}>
        {t("bulk.planNote")}
      </p>
    </PlanFrame>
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
