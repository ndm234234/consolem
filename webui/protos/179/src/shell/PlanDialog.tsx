import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Operation, Unit } from "../core/api/gen/contract.schemas";
import { ApiError, isKept } from "../core/api/problem";
import {
  checkPlan,
  createApply,
  makePlan,
  shrinkTo,
  type LateStep,
  type Plan,
  type UnitPlan,
} from "../core/draft/apply";
import { pointerPath, samePath } from "../core/draft/draft";
import {
  anySending,
  cardUids,
  drafts,
  dropPaths,
  dropSteps,
  openDrafts,
  pageSteps,
  type DraftStep,
} from "../core/draft/drafts";
import { useProblem } from "../core/draft/problems";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { useProblemText } from "../core/i18n/useProblemText";
import { useText } from "../core/i18n/useText";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useDenialText } from "../core/kinds/useDenialText";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { busyOf, queue, showRefused, type JobRow } from "../core/ops/queue";
import { unitKey, unitQuery } from "../core/units/queries";
import { useFieldError } from "../form/errorText";
import { useSizeText } from "../form/storage/size";
import { renewSince } from "../core/draft/blocks";
import { useJob } from "../form/useJob";
import { applyWithPage, flushPage, tellPageErrors } from "../subsystem/openPage";
import { Button } from "../ui/Button";
import { Confirm } from "../ui/Confirm";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/toasts";
import { useNames } from "../form/RefField";
import { useQueueFree } from "../form/useQueueFree";
import { cardFor, planCardFor } from "./cardFor";
import { CARDS } from "./cards";
import { PlanTable, type Cut } from "./PlanTable";
import { useClearPlan } from "./useClearPlan";
import { useFieldName, usePlanLines } from "./useRowText";

/** План карточки uid: что изменится; без uid — план всех правок вкладки. Применяет и даёт отменить. */
export function PlanDialog({ uid, onClose: close }: { uid?: string; onClose: () => void }) {
  // Закрывает себя один раз: отправка кончается позже окна, а карточка могла открыть уже следующее
  const closed = useRef(false);
  const onClose = () => {
    if (closed.current) return;
    closed.current = true;
    close();
  };
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const denialText = useDenialText();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const job = useJob();
  const free = useQueueFree();
  const linesOf = usePlanLines();
  const fieldName = useFieldName();
  const errorText = useFieldError();
  const text = useText();
  const [busy, setBusy] = useState(false);
  // Ошибка, которую видит только карточка: сервер отказал бы, «Применить» не пускает (старая dwSubProblem)
  const problem = useProblem(uid === undefined ? undefined : [uid]);
  const [shrinking, setShrinking] = useState(false);
  const prepared = useQuery({
    queryKey: ["plan", uid],
    // Пока план применяют, сам он не пересчитывается: объекты заняты этой же отправкой
    enabled: !busy,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (!(await flushPage())) toast(t("page.noFlush"));
      const { own, steps } = draftsOf(uid);
      const uids = own.map((d) => d.base.uid);
      if (isBusy(uids)) return { plan: NO_PLAN, refused: "note.busy" as const };
      if (anySending(drafts.getState().sending, uids)) return { plan: NO_PLAN, refused: "card.planSettling" as const };
      const notes = new Set<MessageKey>();
      for (const draft of own) {
        const card = planCardFor(system, draft.base, CARDS);
        const why = await card?.planBlock?.(draft, system, client);
        if (why) return { plan: NO_PLAN, refused: why };
        const more = await card?.planSteps?.(draft, system, client, t);
        steps.push(...(more?.steps ?? []));
        if (more?.note) notes.add(more.note);
      }
      const plan = await makePlan(client, own, steps);
      return { plan, notes, refused: (await checkPlan(system.can, plan.units)) ? null : ("plan.invalid" as const) };
    },
  });
  const clear = useClearPlan();
  // Строку убрали: остальные остаются на экране, пока план считается заново
  const [cutting, setCutting] = useState(0);
  const plan = prepared.data?.refused === null && (cutting > 0 || !prepared.isFetching) ? prepared.data.plan : null;
  const settled = useEffectEvent(() => {
    for (const { base } of prepared.data?.plan.gone ?? []) toast(t("plan.gone", { name: base.name }));
    for (const { unit: at, denial } of prepared.data?.plan.denied ?? [])
      toast(t("rights.plan.denied", { name: at.name, why: denialText(denial) }));
    if (prepared.error) toast(problemText(prepared.error));
    else if (!prepared.data?.refused) {
      // Все правки сняты из-за прав: причину назвало уведомление, пустой план не показываем
      const left = prepared.data?.plan;
      if (!left?.denied.length || left.units.length || left.steps.length) return;
    } else {
      if (prepared.data.refused === "plan.invalid") {
        tellPageErrors();
        // Первый отказ словами, как в старой: поле может быть не на экране
        const { errors } = drafts.getState();
        const first = prepared.data.plan.units
          .map(({ unit }) => ({ unit, error: errors[unit.uid]?.find((e) => e.field) }))
          .find((x) => x.error);
        if (first?.error) {
          const { unit: at, error } = first;
          const own = cardFor(system, at, CARDS)?.planError?.(at, error, { t, text, system });
          const field = own?.field ?? fieldName(at, pointerPath(error.field ?? ""));
          toast(t("plan.invalidAt", { field, why: own?.why ?? errorText(error) }));
          onClose();
          return;
        }
      }
      toast(t(prepared.data.refused));
    }
    onClose();
  });
  useEffect(() => {
    settled();
  }, [prepared.data, prepared.error]);

  const units = plan?.units ?? [];
  const steps = plan?.steps ?? [];
  const clash = units.some((u) => u.rows.some((r) => r.theirs));
  // Строка, которую изменили не здесь, ждёт решения в черновике
  const sent = ownRows(units);
  const less = sent.filter((u) => shrinkTo(u) !== null);
  // С чужими правками выбирают по свойствам: считаем их, а не строки карточки
  const split = new Set(units.filter((u) => !u.rows.some((r) => r.theirs)).map((u) => u.unit.uid));
  const size = ({ unit: u, rows }: UnitPlan) => (split.has(u.uid) ? linesOf(u, rows).length : rows.length);
  const count = (list: readonly UnitPlan[]) => list.reduce((sum, u) => sum + size(u), steps.length);
  const total = count(units);
  const ready = count(sent);
  const unit = useQuery({ ...unitQuery(uid ?? ""), enabled: uid !== undefined }).data;
  const name = unit?.name ?? "";
  const objects = new Set([...units.map((u) => u.unit.uid), ...steps.map((s) => s.owner)]).size;

  const jobTitle = uid === undefined ? t("plan.objects", { n: objects }) : t("plan.named", { name });
  const rowsOf = (items: UnitPlan[], more: DraftStep[]): JobRow[] => {
    const stepOf = (of: string, n: number) =>
      uid === undefined ? t("plan.step", { name: of, n }) : t("plan.step", { name, n: ready });
    return [
      ...items.flatMap((u, item) =>
        Array.from({ length: size(u) }, () => ({
          uid: u.unit.uid,
          name: u.unit.name,
          step: stepOf(u.unit.name, size(u)),
          item,
          want: { version: u.unit.version, values: u.rows.map(({ path, to }) => ({ path, value: to })) },
        })),
      ),
      // Шаг после операции — не её шаг: его состояние ведёт очередь
      ...more.map((s, i) => ({
        uid: s.item.uid,
        name: s.label,
        step: stepOf(s.label, 1),
        ...(s.late ? { own: { state: "wait" as const } } : { item: items.length + i }),
      })),
    ];
  };
  /** Отправить; again — заголовок повтора. Отказ всей операции — отчёт с «Повторить»; false — план устарел. */
  const send = async (what: Left, again?: string): Promise<boolean> => {
    const refused: Left[] = [];
    const show = (op: Operation, items: UnitPlan[], more: DraftStep[], late: LateStep[]) => {
      onClose();
      const rows = rowsOf(items, [...more, ...late.map((l) => l.step)]);
      const at = rows.length - late.length;
      return job.run(
        again ?? jobTitle,
        op,
        rows,
        late.map((l, i) => ({ row: at + i, run: l.run })),
      );
    };
    try {
      const was = drafts.getState();
      const apply = createApply(client, system, show, (left) => refused.push(left));
      const out = await applyWithPage(() => apply(what));
      const n = count(out.ok) - steps.length + out.steps.filter((s) => s.state === "ok").length;
      // «Принято, применится» — не отказ: настоящий отказ называем раньше
      const refusedBy = ({ error }: (typeof out.failed)[number]) =>
        !isKept(error instanceof ApiError ? error.problem : null);
      const first = out.failed.find(refusedBy);
      const kept = out.failed.filter((f) => !refusedBy(f)).length;
      renewSince(was);
      // Об операции скажет её конец
      if (!out.shown)
        toast(
          [
            n > 0 && t("plan.applied", { n }),
            kept > 0 && t("queue.accepted", { n: kept }),
            first && t("plan.failed", { name: first.unit.name, reason: problemText(first.error) }),
          ]
            .filter(Boolean)
            .join(". "),
        );
    } catch (error) {
      const [left] = refused;
      const stale = error instanceof ApiError && error.problem?.code === "VERSION_MISMATCH";
      if (!left || (stale && again === undefined)) {
        toast(problemText(error));
        return false;
      }
      showRefused(jobTitle, rowsOf(left.units, left.steps), {
        error,
        again: async (named) => {
          const uids = new Set(left.units.map((u) => u.unit.uid));
          const own = Object.values(openDrafts(drafts.getState())).filter((d) => uids.has(d.base.uid));
          const fresh = await makePlan(client, own, left.steps);
          return send({ units: ownRows(fresh.units), steps: left.steps }, named);
        },
      });
    }
    onClose();
    return true;
  };
  const submit = async () => {
    const uids = sent.map((u) => u.unit.uid);
    if (isBusy(uids) || anySending(drafts.getState().sending, uids)) {
      toast(t(isBusy(uids) ? "note.busy" : "card.planSettling"));
      return;
    }
    // Идёт другая операция — вторую консоль не начинает, как старая (cardPlanBlock, draftApplyAll)
    if (!free()) return;
    setBusy(true);
    if (await send({ units: sent, steps })) return;
    // Объект изменился, пока смотрели план: показать план заново
    setBusy(false);
    void prepared.refetch();
  };

  const settle = async () => {
    const { data } = await prepared.refetch();
    if (data?.refused === null && !data.plan.units.length && !data.plan.steps.length) onClose();
  };
  /** Убрать строку из плана: правку поля или шаг. */
  const cut = async (row: Cut) => {
    setCutting((n) => n + 1);
    const was = drafts.getState();
    if ("step" in row) dropSteps([row.step]);
    else dropPaths(row.uid, row.paths);
    renewSince(was);
    client.setQueryData<typeof prepared.data>(
      ["plan", uid],
      (data) => data && { ...data, plan: without(data.plan, row) },
    );
    await settle();
    setCutting((n) => n - 1);
  };
  const byStepsOnly = [...new Set(steps.map((s) => s.owner))]
    .filter((id) => !units.some((u) => u.unit.uid === id))
    .flatMap((id) => client.getQueryData<Unit>(unitKey(id)) ?? [])
    .map((u): UnitPlan => ({ unit: u, rows: [] }));
  return (
    <Dialog
      wide
      title={uid === undefined ? t("plan.titleAll", { objects, n: total }) : t("plan.titleOf", { name, n: total })}
      onClose={onClose}
      foot={
        <>
          {total > 0 && (
            <Button
              className="blk-clear"
              disabled={busy}
              onClick={() => {
                clear(
                  uid,
                  uid === undefined ? t("plan.cleared", { n: total }) : t("plan.clearedOf", { name, n: total }),
                );
                onClose();
              }}
            >
              <Icon name="trash" /> {t("add.clear")}
            </Button>
          )}
          <Button onClick={onClose}>{t("common.back")}</Button>
          <Button
            primary
            busy={busy}
            disabled={!ready || problem !== null || prepared.isFetching}
            title={problem ?? (total && !ready ? t("plan.settle") : undefined)}
            onClick={() => (less.length ? setShrinking(true) : void submit())}
          >
            {uid === undefined ? t("plan.applyAll", { n: objects }) : t("plan.apply", { n: ready })}
          </Button>
        </>
      }
    >
      {!plan ? (
        t("common.loading")
      ) : total ? (
        <>
          {problem && (
            <div className="nt bk-warn" role="alert">
              <Icon name="triangle-alert" /> {problem}
            </div>
          )}
          {clash && (
            <div className="nt bk-warn">
              <Icon name="triangle-alert" /> {t(uid === undefined ? "plan.clashAll" : "plan.clash")}
            </div>
          )}
          <PlanTable
            units={units}
            steps={steps}
            uid={uid}
            clash={clash}
            onOpen={(id) => {
              onClose();
              go(nodePlace(place, id), { link: true });
            }}
            onSettle={() => void settle()}
            onCut={busy ? undefined : (row) => void cut(row)}
          />
          {unit && <ServerOff unit={unit} />}
          <p className="sub" style={{ marginBlock: "10px 0" }}>
            {t(
              !units.length && steps.every((s) => s.alone || s.noUndo)
                ? "plan.noUndo"
                : uid === undefined
                  ? "plan.noteAll"
                  : ((unit && cardFor(system, unit, CARDS)?.planFoot) ?? "plan.note"),
            )}
          </p>
          {[...(prepared.data?.notes ?? [])].map((note) => (
            <p key={note} className="sub">
              {t(note)}
            </p>
          ))}
          {[...units, ...byStepsOnly].map(({ unit: u, rows }) => {
            const Note = planCardFor(system, u, CARDS)?.PlanNote;
            return Note && <Note key={u.uid} unit={u} rows={rows} />;
          })}
        </>
      ) : (
        t("plan.empty")
      )}
      {shrinking && (
        <Confirm
          title={t(
            less.every((u) => isOf(system, u.unit.kind, "vms.volume/1")) ? "vol.shrink.title" : "vol.shrink.card",
          )}
          action={t("vol.shrink.do")}
          danger
          warn={t("vol.shrink.lost")}
          onConfirm={() => void submit()}
          onClose={() => setShrinking(false)}
        >
          <ShrinkList less={less} />
        </Confirm>
      )}
    </Dialog>
  );
}

const SHOWN = 3;
/** Что станет меньше: том, его хранилище, прежний и новый объём. */
function ShrinkList({ less }: { less: readonly UnitPlan[] }) {
  const t = useT();
  const system = useSystem();
  const sizeText = useSizeText();
  const shown = less.slice(0, SHOWN);
  const parents = useNames([...new Set(shown.map((u) => u.unit.parentId ?? ""))].filter(Boolean));
  const isVolume = (u: UnitPlan) => isOf(system, u.unit.kind, "vms.volume/1");
  const more = less.length - shown.length;
  return (
    <>
      {shown.map((u) => {
        const words = {
          name: u.unit.name,
          owner: parents.get(u.unit.parentId ?? "") ?? "—",
          from: sizeText(u.unit.properties["sizeBytes"]),
          to: sizeText(shrinkTo(u)),
        };
        return <p key={u.unit.uid}>{t(isVolume(u) ? "vol.shrink.line" : "vol.shrink.cardLine", words)}</p>;
      })}
      {more > 0 && <p>{t(less.every(isVolume) ? "vol.shrink.more" : "vol.shrink.moreObjects", { n: more })}</p>}
    </>
  );
}

/** План без строки. */
const without = (plan: Plan, row: Cut): Plan =>
  "step" in row
    ? { ...plan, gone: [], denied: [], steps: plan.steps.filter((s) => s !== row.step) }
    : {
        ...plan,
        gone: [],
        denied: [],
        units: plan.units
          .map((u) =>
            u.unit.uid === row.uid
              ? { ...u, rows: u.rows.filter((r) => !row.paths.some((p) => samePath(p, r.path))) }
              : u,
          )
          .filter((u) => u.rows.length),
      };
type Left = Pick<Plan, "units" | "steps">;
/** Правки без строк, которые ждут решения. */
const ownRows = (units: readonly UnitPlan[]): UnitPlan[] =>
  units.map(({ unit, rows }) => ({ unit, rows: rows.filter((r) => !r.theirs) })).filter((u) => u.rows.length);
const NO_PLAN: Plan = { units: [], gone: [], denied: [], steps: [] };
/** Правки карточки: её объекта и того, что внутри него. */
function draftsOf(uid: string | undefined) {
  const { steps } = drafts.getState();
  const all = { drafts: openDrafts(drafts.getState()), steps };
  if (uid === undefined) return { own: Object.values(all.drafts), steps: Object.values(all.steps).flat() };
  return { own: cardUids(all.drafts, uid).flatMap((id) => all.drafts[id] ?? []), steps: pageSteps(all.steps, uid) };
}
/** Над объектом черновика идёт групповая операция. */
const isBusy = (uids: readonly string[]) => {
  const busy = busyOf(queue.getState().job);
  return uids.some((uid) => busy.has(uid));
};

/** Сервер объекта без связи: правка не применится. */
function ServerOff({ unit: { uid, properties } }: { unit: Unit }) {
  const t = useT();
  const id = typeof properties["serverId"] === "string" ? properties["serverId"] : "";
  const server = useQuery({ ...unitQuery(id), enabled: id !== "" && id !== uid }).data;
  if (server?.status?.link !== "offline") return null;
  return (
    <div className="nt bk-warn">
      <Icon name="triangle-alert" /> {t("plan.serverOff", { name: server.name })}
    </div>
  );
}
