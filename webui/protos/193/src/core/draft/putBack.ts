import type { QueryClient } from "@tanstack/react-query";
import type { Unit } from "../api/gen/contract.schemas";
import type { Planned } from "../ops/queue";
import { unitKey } from "../units/queries";
import { renewBlocks } from "./blocks";
import { same, samePatch, valueAt, type Path } from "./draft";
import { addSteps, drafts, dropPaths, editUnit, keepMine, replaceStep, type DraftStep } from "./drafts";
import { workedIn } from "./working";

/** Одно поле или поле внутри другого. */
const touches = (a: Path, b: Path) => a.every((key, i) => i >= b.length || key === b[i]);

/**
 * Правки и шаги, которые сервер вернул, — снова в план, против объектов, какие они сейчас. Что человек уже сделал заново,
 * остаётся его. Второй вызов с тем же ничего не добавит. read — свежие объекты; не прочитались — правка идёт против
 * объекта до неё. Ответ — шаги, которых в плане нет: задать их заново может только человек.
 */
export async function putBack(
  client: QueryClient,
  back: readonly Planned[],
  read: (uids: readonly string[]) => Promise<Unit[]>,
): Promise<string[]> {
  const planned = [...new Set(back)];
  const uids = planned.flatMap((p) => ("base" in p ? p.base.uid : p.step.version === undefined ? [] : p.step.item.uid));
  const fresh = await read([...new Set(uids)]).then(
    (units) => new Map(units.map((u) => [u.uid, u])),
    () => null,
  );
  // Сначала правки, потом свежие объекты: иначе поле на миг показывает прежнее значение
  const steps = new Set<DraftStep>();
  for (const p of planned) {
    if ("step" in p) steps.add(p.step);
    else putEdits(p, fresh ? fresh.get(p.base.uid) : p.base);
  }
  const lost = [...steps].filter((step) => !putStep(step, fresh)).map((step) => step.label);
  for (const [uid, unit] of fresh ?? []) client.setQueryData(unitKey(uid), unit);
  renewBlocks();
  return lost;
}

function putEdits({ edits, follows }: Extract<Planned, { base: Unit }>, unit: Unit | undefined) {
  // Объекта больше нет: править нечего
  if (!unit) return;
  const { uid } = unit;
  for (const { path, value, block } of edits) {
    const isSecret = path[0] === "properties" && unit.secrets?.[path[1] ?? ""] !== undefined;
    // Значения у консоли нет: возвращать нечего
    if (isSecret && !value) continue;
    const own = drafts.getState().drafts[uid]?.edits.find((e) => touches(e.path, path));
    if (!own) workedIn(block ?? null, () => editUnit(unit, path, value, follows));
    else if (!isSecret && same(own.value, valueAt(unit, own.path))) dropPaths(uid, [own.path]);
    // Новая правка была против значения, которого после возврата нет
    else keepMine(uid, own.path, valueAt(unit, own.path));
  }
}

/** false — в плане шага нет, и вернуть его нельзя. */
function putStep(step: DraftStep, fresh: ReadonlyMap<string, Unit> | null): boolean {
  const { owner, op, item } = step;
  const unit = fresh?.get(item.uid);
  // Объекта больше нет: шагу менять нечего
  if (fresh && step.version !== undefined && !unit) return true;
  const now = step.version !== undefined && unit ? { ...step, version: unit.version } : step;
  const own = drafts.getState().steps[owner] ?? [];
  const was = own.find((s) => s.item === item);
  if (was) {
    if (was.version !== now.version) replaceStep(was, { ...was, ...(now.version && { version: now.version }) });
    return true;
  }
  // Шаг со своим запросом правит одно место: новый шаг того же места — это он же, сделанный заново
  const isSame = (s: DraftStep) =>
    s.op === op && (step.send ? s.item.params?.["setting"] === item.params?.["setting"] : samePatch(s.item, item));
  if (own.some(isSame)) return true;
  // Этот запрос помнит версию правила, а возврат её сменил: сервер отказывал бы всегда
  if (step.send && step.noUndo) return false;
  const isTaken = !step.send && own.some((s) => s.step === step.step);
  const number = isTaken ? Math.max(0, ...own.map((s) => s.step)) + 1 : step.step;
  workedIn(null, () => addSteps(owner, [{ ...now, step: number }]));
  return true;
}
