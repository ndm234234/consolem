import { compareText } from "../i18n/compare";
import { notifyManager, type QueryClient } from "@tanstack/react-query";
import {
  createOperation,
  getUnit,
  patchUnit,
  putUnitRecordingTarget,
  runUnitAction,
  validateUnits,
} from "../api/gen/contract";
import type {
  Operation,
  OperationItem,
  OperationItemRequest,
  OperationRequest,
  ProblemError,
  RecordingTargetRequest,
  Unit,
  UnitDenial,
  UnitPatch,
} from "../api/gen/contract.schemas";
import { createAction } from "../api/action";
import { ApiError, isKept } from "../api/problem";
import { ifMatch } from "../api/request";
import { unitsQuery } from "../units/lists";
import { unitKey, unitQuery } from "../units/queries";
import { pathDenial } from "../kinds/rights";
import type { System } from "../kinds/system";
import { PARENT, plan, samePath, toPatch, valueAt, type Draft, type PlanRow } from "./draft";
import {
  acceptLater,
  drafts,
  dropApplied,
  dropDraft,
  dropPaths,
  dropSteps,
  forgetAccepted,
  setErrors,
  settleAccepted,
  startSending,
  type DraftStep,
  type Undo,
} from "./drafts";
import { uuid } from "../uuid";

export interface UnitPlan {
  unit: Unit;
  rows: PlanRow[];
}
export interface Plan {
  units: UnitPlan[];
  /** Объектов больше нет: их правки сняты */
  gone: Draft[];
  /** Права вошедшего больше не дают этих правок: они сняты */
  denied: { unit: Unit; denial: UnitDenial }[];
  /** Папки, чей перенос снят: папки, в которую их переносили, больше нет */
  homeless?: Unit[];
  /** Шаги своих страниц подсистем */
  steps: DraftStep[];
}
interface StepOutcome extends Pick<DraftStep, "owner" | "step"> {
  state: "ok" | "fail" | "cancel";
  code?: string;
  createdId?: string;
  /** Как вернуть шаг, который ушёл отдельным запросом */
  undo?: Undo;
}
export interface Outcome {
  ok: UnitPlan[];
  failed: { unit: Unit; error: unknown }[];
  steps: StepOutcome[];
  /** Правки ушли операцией: её показали */
  shown: boolean;
  /** Этот шаг своим запросом не прошёл, а до него что-то уже сделано: остальное ждёт в черновике */
  stopped?: { step: DraftStep; error: unknown };
}
type Can = System["can"];

/** План: правки против свежих объектов. Чужие правки и удаление видны до записи. */
export async function makePlan(client: QueryClient, all: Draft[], steps: DraftStep[]): Promise<Plan> {
  const units: UnitPlan[] = [];
  const gone: Draft[] = [];
  const denied: Plan["denied"] = [];
  const homeless: Unit[] = [];
  await Promise.all(
    all.map(async (draft) => {
      const { uid } = draft.base;
      try {
        const unit = await getUnit(uid);
        client.setQueryData(unitKey(uid), unit);
        const all = plan(draft, unit, drafts.getState().accepted[uid]);
        const closed = all.filter((r) => pathDenial(unit, r.path));
        const denial = closed[0] && pathDenial(unit, closed[0].path);
        if (denial) {
          dropPaths(
            uid,
            closed.map((r) => r.path),
          );
          denied.push({ unit, denial });
        }
        const lost = await lostHome(all);
        if (lost) {
          dropPaths(uid, [PARENT]);
          homeless.push(unit);
        }
        const rows = all.filter((r) => !closed.includes(r) && r !== lost);
        if (rows.length) units.push({ unit, rows });
        // Принятых правок в draft нет (openDrafts): они ждут дальше
        else if (!closed.length && !lost)
          dropPaths(
            uid,
            draft.edits.map((e) => e.path),
          );
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
        dropDraft(uid);
        forgetAccepted(uid);
        gone.push(draft);
      }
    }),
  );
  // Правки вслед за объектом (канал за входом) — сразу после него, как в старой
  const leader = new Map(all.flatMap((d) => (d.follows === undefined ? [] : [[d.base.uid, d.follows] as const])));
  const sorted = parentsFirst(units).filter((u) => !leader.has(u.unit.uid));
  for (const u of units.filter((x) => leader.has(x.unit.uid))) {
    const at = sorted.findIndex((x) => x.unit.uid === leader.get(u.unit.uid));
    sorted.splice(at < 0 ? sorted.length : at + 1, 0, u);
  }
  return { units: sorted, gone, denied, homeless, steps };
}

const isMove = (row: PlanRow) => samePath(row.path, PARENT);
/** Строка переноса в папку, которой уже нет. */
async function lostHome(rows: readonly PlanRow[]): Promise<PlanRow | undefined> {
  const row = rows.find(isMove);
  if (typeof row?.to !== "string") return;
  try {
    await getUnit(row.to);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return row;
    throw e;
  }
  return;
}
/** Шаг, который переносит папку; null — это правка объекта. */
export function moveOf({ unit, rows }: UnitPlan): OperationItemRequest | null {
  const [row] = rows;
  return row && isMove(row) ? { uid: unit.uid, move: row.to as string | null } : null;
}
/** Перенос папки — отдельный шаг операции: правка объекта его родителя не меняет. Сначала все правки, потом переносы. */
export function movesApart(units: readonly UnitPlan[]): UnitPlan[] {
  const part = (fits: (row: PlanRow) => boolean) =>
    units.map(({ unit, rows }) => ({ unit, rows: rows.filter(fits) })).filter((u) => u.rows.length);
  return [...part((r) => !isMove(r)), ...part(isMove)];
}
const FOLDERS = unitsQuery({ implements: "core.folder/1" });
/**
 * Переносы — сверху вниз по итоговому дереву. Сервер выполняет их по очереди, и в другом порядке папка на миг оказалась
 * бы внутри себя: он бы отказал.
 */
async function topDown(client: QueryClient, units: readonly UnitPlan[]): Promise<UnitPlan[]> {
  const list = movesApart(units);
  const moves = list.filter(moveOf);
  if (moves.length < 2) return list;
  const folders = await client.query({ ...FOLDERS, staleTime: 60_000 });
  const parent = new Map(folders.map((f) => [f.uid, f.parentId]));
  for (const at of moves) parent.set(at.unit.uid, moveOf(at)?.move ?? null);
  const depth = ({ unit }: UnitPlan) => {
    const above = new Set<string>();
    for (let at = parent.get(unit.uid); at && !above.has(at); at = parent.get(at)) above.add(at);
    return above.size;
  };
  return [...list.filter((at) => !moveOf(at)), ...moves.toSorted((a, b) => depth(a) - depth(b))];
}

/** По имени, но объект — после своего родителя: правка камеры открывает поля её потоков, а сервер идёт по порядку. */
export function parentsFirst(units: readonly UnitPlan[]): UnitPlan[] {
  const byUid = new Map(units.map(({ unit }) => [unit.uid, unit]));
  const depth = ({ parentId }: Unit): number => {
    const parent = byUid.get(parentId ?? "");
    return parent ? 1 + depth(parent) : 0;
  };
  return units.toSorted((a, b) => depth(a.unit) - depth(b.unit) || compareText(a.unit.name, b.unit.name));
}

/** Меньший объём тома или карты: сервер сотрёт старые записи. */
export function shrinkTo({ unit, rows }: UnitPlan): number | null {
  const to = rows.find((r) => samePath(r.path, SIZE))?.to;
  const now = valueAt(unit, SIZE);
  return typeof to === "number" && typeof now === "number" && to < now ? to : null;
}
const SIZE = ["properties", "sizeBytes"];

/** Правка объекта. Уменьшение сервер примет только со вторым словом — тем же числом. */
function patchOf(of: UnitPlan): UnitPatch {
  const to = shrinkTo(of);
  return toPatch([...of.rows, ...(to === null ? [] : [{ path: ["properties", "confirmShrinkBytes"], to }])]);
}

/** Проверка сервером до записи. true — можно применять. */
export async function checkPlan(can: Can, units: UnitPlan[]): Promise<boolean> {
  // Перенос сервер судит, только когда выполняет
  const patches = movesApart(units).filter((u) => !moveOf(u));
  if (!can("validateUnits") || !patches.length) return true;
  const { items } = await validateUnits({
    items: patches.map((at) => ({ uid: at.unit.uid, patch: patchOf(at) })),
  });
  for (const { index, ok, errors } of items) {
    const at = patches[index];
    if (at) setErrors(at.unit.uid, ok ? [] : (errors ?? []));
  }
  // Отказ без поля — сервер объекта не отвечает: исправлять нечего, остальным он не мешает, его назовёт отчёт
  return items.every((i) => i.ok || !i.errors?.some((e) => e.field));
}

/** Шаг после операции (DraftStep.late) и его запрос: выполненный уходит из черновика. */
export interface LateStep {
  step: DraftStep;
  run: () => Promise<Undo | undefined>;
}
/** Показать операцию и дождаться её конца: её шаги — объекты, за ними шаги страниц, за ними шаги после неё. */
type Show = (operation: Operation, units: UnitPlan[], steps: DraftStep[], late: LateStep[]) => Promise<Operation>;

/** Применить: одной операцией, чтобы откатить её одним «Отменить». Нет операций у системы — правкой каждого объекта. */
export function createApply(
  client: QueryClient,
  { can, feature }: Pick<System, "can" | "feature">,
  show: Show,
  onRefused?: (left: Pick<Plan, "units" | "steps">) => void,
) {
  // Камера стала писать по движению — правило записи заводит сервер
  const params = feature("autoRules") ? { autoRules: true } : undefined;
  const run = createAction<OperationRequest, Operation>((body) => createOperation(body, params));
  const write = async (
    { units, steps: all }: Pick<Plan, "units" | "steps">,
    sent: (at: UnitPlan) => void,
  ): Promise<Outcome> => {
    const out: Outcome = { ok: [], failed: [], steps: [], shown: false };
    const steps = all.filter((s) => !s.alone);
    // Шаги после операции; операции нет — они идут, как остальные отдельные запросы
    const late = units.length || steps.length ? all.filter((s) => s.alone && s.late && s.send) : [];
    const lone = async (step: DraftStep) => {
      const { uid, action = "", params = {} } = step.item;
      let undo: Undo | undefined;
      if (step.send) undo = await step.send();
      else if (step.op === "putUnitRecordingTarget")
        await putUnitRecordingTarget(uid, params as unknown as RecordingTargetRequest);
      else await runUnitAction(uid, action, { idempotencyKey: uuid(), params });
      dropSteps([step]);
      void client.invalidateQueries({ queryKey: unitKey(uid) });
      return undo;
    };
    /** Отдельные запросы по очереди, до первого отказа. */
    const lones = async (list: readonly DraftStep[]) => {
      for (const step of list) {
        try {
          const undo = await lone(step);
          out.steps.push({ owner: step.owner, step: step.step, state: "ok", ...(undo && { undo }) });
        } catch (error) {
          if (!out.steps.length && !out.ok.length && !out.failed.length) throw error;
          out.stopped = { step, error };
          return;
        }
      }
    };
    await lones(all.filter((s) => s.alone && !late.includes(s)));
    if (out.stopped || (!units.length && !steps.length)) return out;
    const later = (at: UnitPlan, unread = false) => {
      acceptLater(at.unit, at.rows, unread);
      // Пока ждали ответа, сервер мог уже применить
      const now = client.getQueryData<Unit>(unitKey(at.unit.uid));
      if (now) settleAccepted(now);
    };
    const settle = async (at: UnitPlan, error: unknown) => {
      // Сначала новое значение, потом снять правку: иначе поле на миг показывает старое
      await client.invalidateQueries({ queryKey: unitKey(at.unit.uid) });
      if (error === null) await refreshDomain(client, at.unit.uid);
      // Экран узнаёт о прочитанном отдельной задачей, позже кэша: окно, открытое в этот миг, взяло бы прежнее значение
      await new Promise<void>((done) => {
        notifyManager.schedule(done);
      });
      if (error === null) {
        dropApplied(at.unit.uid, at.rows);
        out.ok.push(at);
      } else {
        out.failed.push({ unit: at.unit, error });
        if (isKept(error instanceof ApiError ? error.problem : (error as OperationItem))) later(at);
      }
      sent(at);
    };
    if (!can("createOperation")) {
      for (const at of units) {
        try {
          await patchUnit(at.unit.uid, patchOf(at), undefined, ifMatch(at.unit.version));
          await settle(at, null);
        } catch (e) {
          note(at.unit.uid, e);
          await settle(at, e);
        }
      }
      // Правки прошли все — шаги после них; не прошли — шаги ждут в черновике
      if (out.failed.every(({ error }) => isKept(error instanceof ApiError ? error.problem : null))) await lones(late);
      return out;
    }
    let operation: Operation;
    try {
      operation = await run({
        items: [
          ...units.map((at) => moveOf(at) ?? { uid: at.unit.uid, patch: patchOf(at) }),
          ...steps.map((s) => s.item),
        ],
        expectedVersions: versions(units, steps),
        wait: true,
      });
      // Сервер принял операцию: второй раз эти шаги не нужны, даже если итог не прочитается
      dropSteps(steps);
      out.shown = true;
      operation = await show(
        operation,
        units,
        steps,
        late.map((step) => ({ step, run: () => lone(step) })),
      );
    } catch (e) {
      // До запуска отклонена вся операция: поля называет указатель /items/{i}/patch/…
      const problem = e instanceof ApiError ? e.problem : null;
      const found = new Map<string, ProblemError[]>();
      for (const err of problem?.errors ?? (problem?.field ? [problem] : [])) {
        const m = /^\/items\/(\d+)\/(?:patch)?(\/.*)$/.exec(err.field ?? "");
        const at = units[Number(m?.[1])];
        if (at) found.set(at.unit.uid, [...(found.get(at.unit.uid) ?? []), { ...err, field: m?.[2] ?? "" }]);
      }
      for (const [uid, errors] of found) setErrors(uid, errors);
      // Шаги после операции не начинались: повтор возьмёт и их
      if (!out.shown) onRefused?.({ units, steps: [...steps, ...late] });
      // Операцию сервер принял, а итог не прочитался: она применится или уже применилась
      else
        for (const at of units) {
          later(at, true);
          void client.invalidateQueries({ queryKey: unitKey(at.unit.uid) });
        }
      throw e;
    }
    // Дерево, путь и поиск узнают новое место до того, как правку снимут: иначе папка на миг вернётся на старое
    const done = new Set(operation.items.flatMap((i) => (i.state === "ok" ? [i.index] : [])));
    if (units.some((at, i) => moveOf(at) && done.has(i)))
      await Promise.all(
        [["tree"], ["path"], ["units", "fill"], ["units", "found"], FOLDERS.queryKey].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    const settled: Promise<void>[] = [];
    for (const item of operation.items) {
      const step = steps[item.index - units.length];
      if (step) out.steps.push(stepOutcome(step, item));
      const at = units[item.index];
      if (!at) continue;
      const problem = item.code ? { code: item.code, ...(item.params && { params: item.params }) } : null;
      if (problem && item.params?.field) setErrors(at.unit.uid, [{ ...problem, field: item.params.field }]);
      settled.push(settle(at, item.state === "ok" ? null : (problem ?? { code: "other" })));
    }
    await Promise.all(settled);
    await editFailed(units, steps, operation.items);
    return out;
  };
  return async (of: Pick<Plan, "units" | "steps">): Promise<Outcome> => {
    const left = { ...of, units: await topDown(client, of.units) };
    const ends = new Map(left.units.map((at) => [at, startSending(at.unit.uid, at.rows)]));
    try {
      return await write(left, (at) => ends.get(at)?.());
    } finally {
      // Отказ всей операции: до объектов дело не дошло
      for (const end of ends.values()) end();
    }
  };
}

/** «Опции» читают домены списком: новое значение — и туда, до того как снять правку. */
async function refreshDomain(client: QueryClient, uid: string) {
  const queryKey = ["units", "domains"];
  if (!client.getQueryData<Unit[]>(queryKey)?.some((d) => d.uid === uid)) return;
  try {
    const fresh = await client.query({ ...unitQuery(uid), staleTime: Infinity });
    // Чтение, которое началось до записи, вернуло бы прежнее значение
    await client.cancelQueries({ queryKey });
    client.setQueryData<Unit[]>(queryKey, (list) => list?.map((d) => (d.uid === uid ? fresh : d)));
  } catch {
    // Не прочитали — список прочитают ниже
  }
  void client.invalidateQueries({ queryKey });
}

/** Шаги ifEditFails, которые прошли, когда правка их объекта в той же операции не прошла. */
export async function editFailed(units: UnitPlan[], steps: DraftStep[], items: readonly OperationItem[]) {
  // «Принято, применится» (SERVER_OFFLINE с params.kept, камера за NAT) — не отказ
  const failed = new Set(items.filter((i) => units[i.index] && i.state !== "ok" && !isKept(i)).map((i) => i.targetId));
  for (const item of items) {
    const step = steps[item.index - units.length];
    if (!step?.ifEditFails || item.state !== "ok" || !failed.has(item.targetId)) continue;
    const created = (item.rules ?? []).filter((r) => r.change === "created").map((r) => r.id);
    if (created.length) await step.ifEditFails(created);
  }
}

// Версия шага страницы — с момента вызова, она главнее прочитанной позже: чужая правка между ними — конфликт
function versions(units: UnitPlan[], steps: DraftStep[]): Record<string, string> {
  const own = Object.fromEntries(units.map(({ unit }) => [unit.uid, unit.version]));
  for (const { item, version } of steps.toReversed()) if (version !== undefined) own[item.uid] = version;
  return own;
}

function stepOutcome({ owner, step }: DraftStep, { state, code, createdId }: OperationItem): StepOutcome {
  return {
    owner,
    step,
    state: state === "ok" || state === "fail" ? state : "cancel",
    ...(code && { code }),
    ...(createdId && { createdId }),
  };
}

function note(uid: string, e: unknown) {
  const problem = e instanceof ApiError ? e.problem : null;
  if (problem) setErrors(uid, problem.errors ?? [problem]);
}
