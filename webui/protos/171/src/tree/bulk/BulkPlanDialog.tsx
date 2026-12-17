import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { useNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { PlanFrame } from "../../form/PlanFrame";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { allStepsOf, groupBy, opsOf, planOf, stepsOf, type Change, type Skip, type World } from "./plan";
import { reportRows, useBulkRun, useCheck } from "./useBulkRun";
import { useStepText } from "./useStepText";
import { useQueueFree } from "../../form/useQueueFree";

interface Props {
  units: readonly Unit[];
  change: Change;
  world: World;
  onClose: () => void;
  /** sent — сервер операцию принял */
  onDone: (sent: boolean) => void;
}
/** План групповой правки: шаги, скольким объектам, кто не войдёт. */
export function BulkPlanDialog({ units, change, world, onClose, onDone }: Props) {
  const t = useT();
  const { limits } = useSystem();
  const problemText = useProblemText();
  const check = useCheck();
  const run = useBulkRun();
  const free = useQueueFree();
  const stepText = useStepText(units, change);
  const reasonText = ({ reason, text }: Skip) => text ?? t(`bulk.skip.${reason}`);
  const [busy, setBusy] = useState(false);
  const serverOf = ({ properties: { serverId } }: Unit) => (typeof serverId === "string" ? serverId : "");
  const servers = useNames([...new Set(units.map(serverOf))].filter(Boolean));
  const uids = units.map((u) => u.uid);
  const read = useQuery({
    queryKey: ["units", "bulkPlan", uids, change],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const now = await unitsByIds(uids, limits.idsMax);
      return { plan: await check(planOf(now, change, world)), all: allStepsOf(now, change, world) };
    },
  });
  const { plan, all } = (!read.isFetching && read.data) || { plan: undefined, all: new Map<string, never[]>() };
  const live = plan ? stepsOf(plan, change) : new Map<string, never[]>();
  const ops = opsOf(live);
  const title = t("bulk.planTitle", {
    n: units.length,
    steps: all.size,
    secs: Math.max(1, Math.round(ops * 0.25)),
  });
  const apply = async () => {
    // Пока смотрели план, началась другая операция — отказ очереди, как в старой (startQueue)
    if (!plan || !free("queue.busy")) return;
    setBusy(true);
    const end = await run(
      plan,
      units.length,
      reportRows(all, plan, change, { step: (step) => stepText(step).text, skip: reasonText }),
    );
    if (end !== "stale") {
      onDone(end === "sent");
      return;
    }
    toast(problemText({ code: "VERSION_MISMATCH" }));
    setBusy(false);
    void read.refetch();
  };
  const lost = units.filter((u) => world.offline.has(serverOf(u))).length;
  const skips = groupBy(
    (plan?.skips ?? []).filter((s) => s.reason !== "offline"),
    reasonText,
  );
  const warnings = [
    lost > 0 && t("bulk.planOffline", { n: lost }),
    ...[...skips].map(([reason, list]) => t("bulk.skipped", { n: list.length, reason, names: namesOf(list) })),
    all.has("archiveId") && t("bulk.planArchive"),
  ].filter((x) => x !== false);
  return (
    <PlanFrame
      title={plan ? title : t("bulk.plan")}
      onClose={onClose}
      busy={busy}
      foot={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button primary busy={busy} disabled={!ops} onClick={() => void apply()}>
            {t("plan.apply", { n: ops })}
          </Button>
        </>
      }
    >
      {read.error ? (
        problemText(read.error)
      ) : !plan ? (
        t("common.loading")
      ) : (
        <>
          {all.size ? (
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
                {[...all].map(([step, { length: total }], i) => {
                  const list = live.get(step) ?? [];
                  const at = new Set(list.map(({ unit }) => servers.get(serverOf(unit)) ?? t("contents.noServer")));
                  const { text, after } = stepText(step);
                  return (
                    <tr key={step}>
                      <td className="bk-num">{i + 1}</td>
                      <td>{text}</td>
                      <td className="bk-num">
                        {list.length}
                        {list.length < total && <span className="bk-mixed"> / {total}</span>}
                      </td>
                      <td>{[...at].join(", ") || "—"}</td>
                      <td className="bk-note">{after}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            t("plan.empty")
          )}
          {warnings.map((text) => (
            <div className="nt bk-warn" key={text}>
              <Icon name="triangle-alert" /> {text}
            </div>
          ))}
          <p className="sub" style={{ marginBlock: "10px 0" }}>
            {t("bulk.planNote")}
          </p>
        </>
      )}
    </PlanFrame>
  );
}
const namesOf = (list: readonly Skip[]) =>
  list
    .slice(0, 3)
    .map((s) => s.unit.name)
    .join(", ") + (list.length > 3 ? "…" : "");
