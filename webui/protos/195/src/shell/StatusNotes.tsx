import type { ReactNode } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { isOf } from "../core/kinds/abilities";
import { isPlugin } from "../core/kinds/plugin";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { pagePlace } from "../core/nav/rulesPage";
import { waitingOf } from "../core/ops/kept";
import { isDone, itemOf, rowState, queue, useQueue } from "../core/ops/queue";
import { useNamedRules } from "../core/rules";
import { unitNode } from "../core/units/queries";
import { saysHealth } from "../form/plugin/health";
import { PluginNotes } from "../form/plugin/PluginNotes";
import { useJob } from "../form/useJob";
import { nodeStatus, type Fault } from "../tree/nodeStatus";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

const FAULT_ICONS = { auth: "lock", conn: "unplug", drv: "cpu" } as const;

/** Шаг этого объекта не применился: почему и что сделать. */
function NotApplied({ uid }: { uid: string }) {
  const t = useT();
  const { can } = useSystem();
  const problemText = useProblemText();
  const { retry } = useJob();
  const job = useQueue((s) => (s.hushed.has(uid) ? null : s.job));
  const waits = useDrafts((s) => uid in s.accepted);
  if (!job || !isDone(job)) return null;
  // «Принято, применится» — не отказ: о нём говорит Later
  const refused = job.rows.filter((r) => r.uid === uid && rowState(job, r) === "fail");
  const why = refused.map((r) => {
    const { code, params } = itemOf(job, r) ?? {};
    // Вторая правка до применения первой
    if (waits && code === "VERSION_MISMATCH") return t("note.earlier");
    return problemText(job.refused?.error ?? r.own?.error ?? { code: code ?? "", ...(params && { params }) }).replace(
      /[.\s]+$/,
      "",
    );
  });
  if (!why.length) return null;
  return (
    <div className="nt bk-warn card-op-fail">
      <Icon name="triangle-alert" />
      <span className="card-op-fail-t">{t("note.notApplied", { text: [...new Set(why)].join("; ") })}</span>
      {(job.refused ?? can("retryFailedOperation")) && (
        <Button small onClick={() => void retry(job)}>
          {t("common.retry")}
        </Button>
      )}
      <Button small onClick={() => queue.setState({ open: true })}>
        {t("queue.report")}
      </Button>
    </div>
  );
}

/** Сервер принял правку, но ещё не применил. */
function Later({ uid }: { uid: string }) {
  const t = useT();
  const edited = useDrafts((s) => s.accepted[uid]?.some((a) => !a.unread) === true);
  // Операция над выборкой черновика не ведёт: о ней знает очередь
  const inJob = useQueue(({ job }) => waitingOf(job).includes(uid));
  const waits = edited || inJob;
  return (
    waits && (
      <div className="nt" role="status">
        {t("note.accepted")}
      </div>
    )
  );
}

/** Над карточкой: что с объектом сейчас и что с этим делать. */
export function StatusNotes({ unit, tab }: { unit: Unit; tab: string }) {
  const t = useT();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const busy = useQueue(
    ({ job }) => job?.operation.state !== "done" && job?.operation.items.some((i) => i.targetId === unit.uid) === true,
  );
  const { faultText, disabledByRuleId } = unit.status?.observed ?? {};
  const node = { ...unitNode(unit), implements: system.kinds.get(unit.kind)?.implements ?? [] };
  const { mark } = nodeStatus(node);
  const isCamera = isOf(system, unit.kind, "vms.camera/1");
  const { data: rules } = useNamedRules(typeof disabledByRuleId === "string");
  const offRule = rules?.find((r) => r.id === disabledByRuleId);
  const hasApp = (id: string) => system.apps.some((a) => a.id === id);
  return (
    <>
      {typeof faultText === "string" && faultText && (
        <div className="nt" role="status">
          {faultText}
        </div>
      )}
      {busy && (
        <div className="nt" role="status">
          {t("note.busy")}
        </div>
      )}
      <Later uid={unit.uid} />
      <NotApplied uid={unit.uid} />
      <PluginNotes unit={unit} />
      {mark && mark !== "license" && !(isPlugin(system, unit.kind) && saysHealth(unit)) && (
        <FaultNote fault={mark}>
          {mark === "auth" && tab !== "gen" && (
            <button
              type="button"
              className="lk lk-act"
              onClick={() => go({ ...place, app: "hw", node: unit.uid, tab: "gen" })}
            >
              {t("note.toConnection")}
            </button>
          )}
        </FaultNote>
      )}
      {isCamera && mark === "license" && (
        <div className="nt err" role="status">
          {t("note.license")}{" "}
          {hasApp("sys") && (
            <button type="button" className="lk lk-act" onClick={() => go({ app: "sys" })}>
              {t("note.toLicenses")}
            </button>
          )}
        </div>
      )}
      {isCamera && typeof disabledByRuleId === "string" && (
        <div className="nt" role="status">
          {offRule ? t("note.byRuleNamed", { name: offRule.name }) : t("note.byRule")}{" "}
          {hasApp("rules") && (
            <button
              type="button"
              className="lk lk-act"
              onClick={() => go(pagePlace({ type: "rule", id: disabledByRuleId }))}
            >
              {t("note.toRule")}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function FaultNote({ fault, children }: { fault: Fault; children: ReactNode }) {
  const t = useT();
  return (
    <div className="nt err dev-err-nt" role="status">
      <span className={`n-err e-${fault}`}>
        <Icon name={FAULT_ICONS[fault]} size={12} />
      </span>
      <span>
        <b>{t(`note.fault.${fault}`)}</b> {t(`note.fix.${fault}`)} {children}
      </span>
    </div>
  );
}
