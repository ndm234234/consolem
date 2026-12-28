import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Operation, Problem, ProblemError, Unit } from "../core/api/gen/contract.schemas";
import { ApiError, isKept } from "../core/api/problem";
import {
  checkPlan,
  createApply,
  makePlan,
  moveOf,
  shrinkTo,
  type LateStep,
  type Plan,
  type UnitPlan,
} from "../core/draft/apply";
import { pointerPath, samePath, toPatch } from "../core/draft/draft";
import {
  anySending,
  cardUids,
  covers,
  drafts,
  dropPaths,
  dropSteps,
  openDrafts,
  pageSteps,
  setErrors,
  useDrafts,
  type DraftStep,
  type Undo,
} from "../core/draft/drafts";
import { useProblem } from "../core/draft/problems";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import type { SectionPlan } from "../core/kinds/section";
import { useProblemText } from "../core/i18n/useProblemText";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useDenialText } from "../core/kinds/useDenialText";
import { nav, useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { busyOf, queue, showRefused, type JobRow, type Planned } from "../core/ops/queue";
import { unitKey, unitQuery } from "../core/units/queries";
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
import { useNamed, usePlanSubject } from "./planSubject";
import { planOfStep, refreshSteps, UNTOUCHED } from "./sectionPlans";
import { Refusals, type FieldRefusal, type Refusal } from "./Refusals";
import { useClearPlan } from "./useClearPlan";
import { useGoToRefused } from "./useGoToRefused";
import { useFieldName, usePlanLines } from "./useRowText";

interface Props {
  uid?: string;
  /** План раздела: правки этих владельцев */
  section?: { plan: SectionPlan; owners: readonly string[] };
  onClose: () => void;
}
/** План карточки uid или раздела: что изменится; без них — план всех правок вкладки. Применяет и даёт отменить. */
export function PlanDialog({ uid, section, onClose: close }: Props) {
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
  const goToRefused = useGoToRefused();
  const errors = useDrafts((s) => s.errors);
  // Сервер отклонил саму запись: причины остаются в окне, пока план не изменят или не отправят снова
  const [failed, setFailed] = useState<readonly Refusal[]>([]);
  // Окно закрывают ради поля: фокус ставит переход, а не окно
  const leaving = useRef(false);
  const [busy, setBusy] = useState(false);
  // Ошибка, которую видит только карточка: сервер отказал бы, «Применить» не пускает (старая dwSubProblem)
  const problem = useProblem(uid === undefined ? undefined : [uid]);
  const [shrinking, setShrinking] = useState(false);
  const prepared = useQuery({
    queryKey: ["plan", uid, section?.owners],
    // Пока план применяют, сам он не пересчитывается: объекты заняты этой же отправкой
    enabled: !busy,
    staleTime: 0,
    gcTime: 0,
    // Шаги — те же объекты, что в черновике: копию после «Применить» из черновика не убрать
    structuralSharing: false,
    queryFn: async () => {
      if (!(await flushPage())) toast(t("page.noFlush"));
      if (uid === undefined) await refreshSteps(client);
      const { own, steps } = draftsOf(uid, section?.owners);
      const uids = own.map((d) => d.base.uid);
      const settling = [...uids, ...steps.filter(planOfStep).map((s) => s.owner)];
      if (isBusy(uids)) return { plan: NO_PLAN, refused: "note.busy" as const };
      if (anySending(drafts.getState().sending, settling))
        return { plan: NO_PLAN, refused: "card.planSettling" as const };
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
  const invalid = prepared.data?.refused === "plan.invalid";
  const plan =
    (invalid || prepared.data?.refused === null) && (cutting > 0 || !prepared.isFetching) ? prepared.data?.plan : null;
  const settled = useEffectEvent(() => {
    for (const { base } of prepared.data?.plan.gone ?? []) toast(t("plan.gone", { name: base.name }));
    for (const { unit: at, denial } of prepared.data?.plan.denied ?? [])
      toast(t("rights.plan.denied", { name: at.name, why: denialText(denial) }));
    for (const { name: of } of prepared.data?.plan.homeless ?? []) toast(t("plan.place.gone", { name: of }));
    if (prepared.error) toast(problemText(prepared.error));
    else if (prepared.data?.refused === "plan.invalid") {
      // Окно остаётся: причины — в нём, у полей и на странице подсистемы
      tellPageErrors();
      return;
    } else if (!prepared.data?.refused) {
      // Все правки сняты из-за прав: причину назвало уведомление, пустой план не показываем
      const left = prepared.data?.plan;
      if (!left || !(left.denied.length + (left.homeless?.length ?? 0)) || left.units.length || left.steps.length)
        return;
    } else toast(t(prepared.data.refused));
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
  const size = ({ unit: u, rows }: UnitPlan) =>
    section || split.has(u.uid) ? linesOf(u, rows, section !== undefined).length : rows.length;
  const count = (list: readonly UnitPlan[]) => list.reduce((sum, u) => sum + size(u), steps.length);
  const total = count(units);
  const ready = count(sent);
  const unit = useQuery({ ...unitQuery(uid ?? ""), enabled: uid !== undefined }).data;
  const others = usePlanSubject(uid);
  const named = useNamed();
  const [other] = others;
  const name = (other ?? unit)?.name ?? "";
  // План называет один объект или говорит, сколько их
  const many = uid === undefined || others.length > 1;
  // Политика входа — не объект: она одна на систему
  const [shared] = steps.flatMap((s) => planOfStep(s) ?? []);
  const objects = new Set([...units.map((u) => u.unit.uid), ...steps.filter((s) => !planOfStep(s)).map((s) => s.owner)])
    .size;

  const about = section?.plan ?? (objects ? undefined : shared);
  const jobTitle = about ? t(about.name) : many ? t("plan.objects", { n: objects }) : t("plan.named", { name });
  /** was — черновик до отправки: строка помнит, что из него ушло, и возврат выполненного кладёт это обратно. */
  const rowsOf = (items: UnitPlan[], more: DraftStep[], was: ReturnType<typeof drafts.getState>): JobRow[] => {
    const editsOf = ({ unit: base, rows }: UnitPlan): Planned => {
      const { edits = [], follows } = was.drafts[base.uid] ?? {};
      const own = edits.filter((e) => rows.some((r) => samePath(r.path, e.path)));
      return { base, edits: own, ...(follows !== undefined && { follows }) };
    };
    const drafted = new Set(Object.values(was.steps).flat());
    const stepOf = (of: string, n: number) =>
      many ? t("plan.step", { name: of, n }) : t("plan.step", { name, n: ready });
    // Раздел правит много страниц сразу: отчёт называет каждую правку, а не их число
    const stepsOf = (u: UnitPlan): string[] =>
      section
        ? linesOf(u.unit, u.rows, true).map(({ row, own }) => own?.label ?? fieldName(u.unit, row.path))
        : Array.from({ length: size(u) }, () => stepOf(u.unit.name, size(u)));
    return [
      ...items.flatMap((u, item) => {
        const { uid: id, name: of, version, kind, secrets } = u.unit;
        const own = {
          uid: id,
          name: of,
          item,
          want: { version, values: u.rows.map(({ path, to }) => ({ path, value: to })) },
          sent: { item: moveOf(u) ?? { uid: id, patch: toPatch(u.rows) }, kind, ...(secrets && { secrets }) },
          plan: editsOf(u),
        };
        return stepsOf(u).map((step) => ({ ...own, step }));
      }),
      // Шаг после операции — не её шаг: его состояние ведёт очередь
      ...more.map((s, i) => {
        const plan = planOfStep(s);
        const at = plan?.placeOfStep(s);
        const kind = client.getQueryData<Unit>(unitKey(s.item.uid))?.kind;
        return {
          uid: s.item.uid,
          name: plan ? t(plan.shared) : s.label,
          step: plan ? s.label : stepOf(s.label, 1),
          ...(at && { system: at }),
          ...(s.late
            ? { own: { state: "wait" as const } }
            : { item: items.length + i, sent: { item: s.item, ...(kind !== undefined && { kind }) } }),
          // Шаг, который карточка добавила к плану сама, в черновике не лежал: новый план добавит его снова
          ...(drafted.has(s) && { plan: { step: s } }),
        };
      }),
    ];
  };
  /** Отправить; again — заголовок повтора из отчёта: окна уже нет. Отказ всей операции — отчёт с «Повторить», а назвал
   * сервер поля — окно. false — окно остаётся: план устарел или сервер отклонил правку. */
  const send = async (what: Left, again?: string, prior: readonly string[] = []): Promise<boolean> => {
    const refused: Left[] = [];
    /** Отдельные запросы, которые уже выполнены, раз дошло до операции. waiting — шаги, до которых не дошло. */
    const doneBefore = (waiting: readonly DraftStep[]) => [
      ...prior,
      ...what.steps.filter((s) => s.alone && !waiting.includes(s)).map((s) => s.label),
    ];
    const was = drafts.getState();
    const show = (op: Operation, items: UnitPlan[], more: DraftStep[], late: LateStep[]) => {
      onClose();
      const rows = rowsOf(items, [...more, ...late.map((l) => l.step)], was);
      const before = doneBefore(late.map((l) => l.step));
      const at = rows.length - late.length;
      return job.run(
        again ?? jobTitle,
        op,
        rows,
        late.map((l, i) => ({ row: at + i, run: l.run })),
        before.length ? { before } : {},
      );
    };
    try {
      const apply = createApply(client, system, show, (left) => refused.push(left));
      const out = await applyWithPage(() => apply(what));
      const n = count(out.ok) - steps.length + out.steps.filter((s) => s.state === "ok").length;
      // «Принято, применится» — не отказ: настоящий отказ называем раньше
      const refusedBy = ({ error }: (typeof out.failed)[number]) =>
        !isKept(error instanceof ApiError ? error.problem : null);
      const refusals = out.failed.filter(refusedBy);
      const first = refusals[0];
      const stay = first !== undefined && !out.shown && again === undefined && !closed.current;
      const kept = out.failed.filter((f) => !refusedBy(f)).length;
      renewSince(was);
      // Об операции скажет её конец
      const said = [
        n > 0 && t("plan.applied", { n }),
        kept > 0 && t("queue.accepted", { n: kept }),
        first && !stay && t("plan.failed", { name: first.unit.name, reason: problemText(first.error) }),
        out.stopped && t("plan.failed", { name: out.stopped.step.label, reason: problemText(out.stopped.error) }),
      ].filter(Boolean);
      // План раздела обещает «Отменить». Операции нет — возвращаем шаги своими запросами; объекты так не вернуть
      const undos = !section || out.shown || out.ok.length ? [] : out.steps.flatMap((s) => s.undo ?? []);
      if (!out.shown && said.length)
        toast(
          said.join(". "),
          undos.length ? { label: t("common.undo"), secs: 8, run: () => void undoAll(undos) } : undefined,
        );
      if (stay) {
        setFailed(
          refusals.flatMap(({ unit: at, error }) =>
            refusalsOf(at, error instanceof ApiError ? error.problem : null, problemText(error)),
          ),
        );
        return false;
      }
      // Окно показывает, что осталось
      if (out.stopped && again === undefined) return false;
    } catch (error) {
      const [left] = refused;
      const stale = error instanceof ApiError && error.problem?.code === "VERSION_MISMATCH";
      if (!left || (stale && again === undefined)) {
        toast(problemText(error));
        return false;
      }
      // Причины — по полям: их исправляют в карточке, повторять ту же операцию незачем
      const named = fieldRefusals(drafts.getState().errors, left.units);
      if (again === undefined && !closed.current && error instanceof ApiError && named.length) {
        setFailed(named);
        return false;
      }
      const before = doneBefore(left.steps);
      const refusal = {
        error,
        again: async (named: string) => {
          const uids = new Set(left.units.map((u) => u.unit.uid));
          const own = Object.values(openDrafts(drafts.getState())).filter((d) => uids.has(d.base.uid));
          const fresh = await makePlan(client, own, left.steps);
          const homeless = fresh.homeless ?? [];
          for (const { name: of } of homeless) toast(t("plan.place.gone", { name: of }));
          // Ответ на первую отправку потерялся, а сервер всё применил
          if (own.length && ![fresh.units, fresh.gone, fresh.denied, homeless, left.steps].some((list) => list.length))
            toast(t("queue.sum.already"));
          return send({ units: ownRows(fresh.units), steps: left.steps }, named, before);
        },
      };
      showRefused(jobTitle, rowsOf(left.units, left.steps, was), refusal, before);
    }
    onClose();
    return true;
  };
  const undoAll = async (undos: readonly Undo[]) => {
    try {
      for (const undo of undos.toReversed()) await undo();
      toast(t("opt.undone"));
    } catch (e) {
      toast(problemText(e));
    }
  };
  const submit = async () => {
    const uids = sent.map((u) => u.unit.uid);
    if (isBusy(uids) || anySending(drafts.getState().sending, uids)) {
      toast(t(isBusy(uids) ? "note.busy" : "card.planSettling"));
      return;
    }
    // Идёт другая операция — вторую консоль не начинает, как старая (cardPlanBlock, draftApplyAll)
    if (!free()) return;
    setFailed([]);
    // Поля, которые сервер назвал в прошлый раз, к этой отправке не относятся
    for (const at of uids)
      setErrors(
        at,
        (errors[at] ?? []).filter((e) => !e.field),
      );
    setBusy(true);
    if (await send({ units: sent, steps })) return;
    // Объект изменился, пока смотрели план, или сервер отклонил правку: показать, что осталось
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
    // Причины остальных строк остаются
    if ("paths" in row)
      setFailed((list) =>
        list.filter(
          (f) => f.unit.uid !== row.uid || ("error" in f && !row.paths.some((path) => covers(f.error, path))),
        ),
      );
    const was = drafts.getState();
    if ("step" in row) dropSteps([row.step]);
    else dropPaths(row.uid, row.paths);
    renewSince(was);
    client.setQueryData<typeof prepared.data>(
      ["plan", uid, section?.owners],
      (data) => data && { ...data, plan: without(data.plan, row) },
    );
    await settle();
    setCutting((n) => n - 1);
  };
  // Проверка назвала поля — они свежее ответа на прошлую отправку
  const refusals: readonly Refusal[] = invalid ? fieldRefusals(errors, units) : failed;
  const goTo = ({ unit: at, error }: FieldRefusal) => {
    leaving.current = true;
    // Отказ самой записи: проверка плана его не видит и сняла отметку с поля
    if (!invalid)
      setErrors(
        at.uid,
        failed.flatMap((f) => ("error" in f && f.unit.uid === at.uid ? [f.error] : [])),
      );
    onClose();
    const own = section?.plan.placeOf(pointerPath(error.field ?? ""), at.uid);
    // Рельс показывает другой домен — переключаем: иначе поля на странице нет
    if (own) go(own, { link: true, ...(nav.getState().domain !== null && { domain: at.uid }) });
    else void goToRefused(at, error);
  };
  const byStepsOnly = [...new Set(steps.map((s) => s.owner))]
    .filter((id) => !units.some((u) => u.unit.uid === id))
    .flatMap((id) => client.getQueryData<Unit>(unitKey(id)) ?? [])
    .map((u): UnitPlan => ({ unit: u, rows: [] }));
  return (
    <Dialog
      wide
      title={
        section
          ? t(section.plan.title, { n: total })
          : uid === undefined
            ? shared
              ? t("opt.plan.all", { n: total })
              : t("plan.titleAll", { objects, n: total })
            : many
              ? t("plan.titleMany", { objects, n: total })
              : t("plan.titleOf", { name, n: total })
      }
      onClose={onClose}
      back={() => !leaving.current}
      foot={
        <>
          {total > 0 && (
            <Button
              className="blk-clear"
              disabled={busy}
              onClick={() => {
                section?.plan.forget();
                clear(
                  section?.owners ?? uid,
                  others.length > 1
                    ? t("plan.clearedNames", { names: named(others) })
                    : uid === undefined
                      ? t("plan.cleared", { n: total })
                      : t("plan.clearedOf", { name, n: total }),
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
            disabled={!ready || problem !== null || invalid || prepared.isFetching}
            title={problem ?? (invalid ? t("plan.refusedFirst") : total && !ready ? t("plan.settle") : undefined)}
            onClick={() => (less.length ? setShrinking(true) : void submit())}
          >
            {uid === undefined && !section && !shared
              ? t("plan.applyAll", { n: objects })
              : t("plan.apply", { n: ready })}
          </Button>
        </>
      }
    >
      {!plan ? (
        t("common.loading")
      ) : total ? (
        <>
          {problem && !invalid && (
            <div className="nt bk-warn" role="alert">
              <Icon name="triangle-alert" /> {problem}
            </div>
          )}
          {refusals.length > 0 && <Refusals list={refusals} uid={uid} onGo={goTo} />}
          {clash && (
            <div className="nt bk-warn">
              <Icon name="triangle-alert" /> {t(uid === undefined && !section ? "plan.clashAll" : "plan.clash")}
            </div>
          )}
          <PlanTable
            units={units}
            steps={steps}
            uid={uid}
            inSection={section !== undefined}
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
              section
                ? section.plan.note
                : !units.length && steps.every((s) => s.alone || s.noUndo)
                  ? "plan.noUndo"
                  : uid === undefined
                    ? "plan.noteAll"
                    : ((unit && cardFor(system, unit, CARDS)?.planFoot) ?? "plan.note"),
            )}
          </p>
          {section?.plan.Note && <section.plan.Note />}
          {(section ? [section.plan.Untouched] : uid === undefined ? UNTOUCHED : []).map(
            (Untouched, i) => Untouched && <Untouched key={i} />,
          )}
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

/** Отказы по полям у объектов плана. */
const fieldRefusals = (
  errors: Readonly<Record<string, readonly ProblemError[]>>,
  units: readonly UnitPlan[],
): FieldRefusal[] =>
  // Папка, которую и правят, и переносят, — две части плана
  [...new Map(units.map(({ unit }) => [unit.uid, unit])).values()].flatMap((unit) =>
    (errors[unit.uid] ?? []).filter((e) => e.field).map((error) => ({ unit, error })),
  );
/** Отказ записи объекта: по полям, а сервер их не назвал — одной причиной. */
function refusalsOf(unit: Unit, problem: Problem | null, reason: string): Refusal[] {
  const fields = (problem?.errors ?? (problem ? [problem] : [])).filter((e) => e.field);
  return fields.length ? fields.map((error) => ({ unit, error })) : [{ unit, reason }];
}

/** План без строки. */
const without = (plan: Plan, row: Cut): Plan =>
  "step" in row
    ? { ...plan, gone: [], denied: [], homeless: [], steps: plan.steps.filter((s) => s !== row.step) }
    : {
        ...plan,
        gone: [],
        denied: [],
        homeless: [],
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
function draftsOf(uid: string | undefined, owners?: readonly string[]) {
  const { steps } = drafts.getState();
  const all = { drafts: openDrafts(drafts.getState()), steps };
  if (owners)
    return { own: owners.flatMap((id) => all.drafts[id] ?? []), steps: owners.flatMap((id) => steps[id] ?? []) };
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
