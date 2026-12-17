import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { JobRow } from "../../../core/ops/queue";
import { useOperationJob } from "../../../form/useOperationJob";
import { useQueueFree } from "../../../form/useQueueFree";
import { Button } from "../../../ui/Button";
import { PlanFrame } from "../../../form/PlanFrame";
import { Icon } from "../../../ui/Icon";
import { RowsTable } from "./RowsTable";
import type { Plan } from "./usePlan";

interface Props {
  action: "reset" | "copy";
  plan: Plan;
  onBack: () => void;
  onClose: () => void;
}
/** План обоих окон: таблица на каждый детектор и одна операция на всех. */
export function PlanWindow({ action, plan: { targets, unread }, onBack, onClose }: Props) {
  const t = useT();
  const free = useQueueFree();
  const send = useOperationJob();
  const [busy, setBusy] = useState(false);
  const total = targets.reduce((sum, { rows }) => sum + rows.length, 0);

  const apply = async () => {
    if (!free()) return;
    setBusy(true);
    const changed = targets.filter(({ rows }) => rows.length > 0);
    const [first] = changed;
    const what = changed.length === 1 && first ? `«${first.unit.name}»` : t("det.act.count", { n: changed.length });
    const skipped = targets.filter(({ skip }) => skip.length > 0);
    const left = [...skipped.map(({ unit, skip }) => ({ unit, reason: skip.join("; ") })), ...unread];
    const report: JobRow[] = [
      ...changed.map(({ unit, rows }, item) => ({
        uid: unit.uid,
        name: unit.name,
        step: t("plan.count", { n: rows.length }),
        item,
      })),
      // Пропущенное — в отчёте с причиной; отказом отчёт его не считает
      ...left.map(({ unit, reason }) => ({
        uid: unit.uid,
        name: unit.name,
        step: t("det.act.settings"),
        left: { state: "skip" as const, reason },
      })),
    ];
    await send(
      t(action === "reset" ? "det.act.job.reset" : "det.act.job.copy", { what }),
      changed.map(({ unit, patch }) => ({ uid: unit.uid, patch: { properties: patch } })),
      changed.map(({ unit }) => unit),
      report,
    );
    onClose();
  };
  return (
    <PlanFrame
      title={t("det.act.plan", { n: targets.length, changes: t("plan.count", { n: total }) })}
      onClose={onClose}
      busy={busy}
      foot={
        <>
          <Button disabled={busy} onClick={onBack}>
            {t("common.back")}
          </Button>
          <Button primary busy={busy} disabled={!total} onClick={() => void apply()}>
            {t(action === "reset" ? "det.act.doReset" : "plan.apply", { n: total })}
          </Button>
        </>
      }
    >
      {unread.length > 0 && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {unread.map(({ unit, reason }) => `«${unit.name}»: ${reason}`).join("; ")}
        </div>
      )}
      {targets.map(({ unit, rows, skip }) => (
        <div key={unit.uid}>
          <h5 className="dac-h">
            {unit.name} <span className="sub">{t("plan.count", { n: rows.length })}</span>
          </h5>
          {rows.length > 0 ? <RowsTable rows={rows} /> : <p className="sub">{t("det.act.nothing")}</p>}
          {skip.length > 0 && (
            <ul className="dac-skip">
              {skip.map((text) => (
                <li key={text}>{t("det.act.skipped", { text })}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <p className="sub">{t("det.act.foot")}</p>
    </PlanFrame>
  );
}
