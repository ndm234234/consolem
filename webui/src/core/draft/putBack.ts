import type { QueryClient } from "@tanstack/react-query";
import type { Unit } from "../api/gen/contract.schemas";
import type { Planned } from "../ops/queue";
import type { Present } from "../units/present";
import { unitKey } from "../units/queries";
import { renewBlocks } from "./blocks";
import { sameAt, samePatch, valueAt, type Path } from "./draft";
import { addSteps, drafts, dropPaths, editUnit, keepMine, replaceStep, type DraftStep } from "./drafts";
import { workedIn } from "./working";

/** Одно поле или поле внутри другого. */
const touches = (a: Path, b: Path) => a.every((key, i) => i >= b.length || key === b[i]);

/**
 * Правки и шаги, которые сервер вернул, — снова в план, против объектов, какие они сейчас. Что человек уже сделал заново,
 * остаётся его. Второй вызов с тем же ничего не добавит. read — свежие объекты; объект не прочитался — правка идёт против
 * объекта до неё. Ответ — чего в плане нет: lost — задать заново может только человек, gone — объектов больше нет.
 */
export async function putBack(
  client: QueryClient,
  back: readonly Planned[],
  read: (uids: readonly string[]) => Promise<Present>,
): Promise<{ lost: string[]; gone: string[] }> {
  const planned = [...new Set(back)];
  const uids = planned.flatMap((p) => ("base" in p ? p.base.uid : p.step.version === undefined ? [] : p.step.item.uid));
  const { units, gone } = await read([...new Set(uids)]).catch((): Present => ({ units: [], gone: new Set() }));
  const fresh = new Map(units.map((u) => [u.uid, u]));
  const lost = new Set<string>();
  const missing = new Set<string>();
  // Сначала правки, потом свежие объекты: иначе поле на миг показывает прежнее значение
  const steps = new Set<DraftStep>();
  for (const p of planned) {
    if ("step" in p) steps.add(p.step);
    else if (gone.has(p.base.uid)) missing.add(p.base.name);
    else if (!putEdits(p, fresh.get(p.base.uid) ?? p.base)) lost.add(p.base.name);
  }
  for (const step of steps) {
    if (step.version !== undefined && gone.has(step.item.uid)) missing.add(step.label);
    else if (!putStep(step, fresh.get(step.item.uid))) lost.add(step.label);
  }
  for (const [uid, unit] of fresh) client.setQueryData(unitKey(uid), unit);
  renewBlocks();
  return { lost: [...lost], gone: [...missing] };
}

/** false — часть правок в план не легла: человек уже правит то же место иначе. */
function putEdits({ edits, follows }: Extract<Planned, { base: Unit }>, unit: Unit): boolean {
  const { uid } = unit;
  let isWhole = true;
  for (const { path, value, block } of edits) {
    const isSecret = path[0] === "properties" && unit.secrets?.[path[1] ?? ""] !== undefined;
    // Значения у консоли нет: возвращать нечего
    if (isSecret && !value) continue;
    const own = drafts.getState().drafts[uid]?.edits.find((e) => touches(e.path, path));
    // Правят поле внутри этого или то, внутри которого оно лежит: вместе обе правки в план не лягут
    if (own && own.path.length !== path.length) isWhole = false;
    if (!own) workedIn(block ?? null, () => editUnit(unit, path, value, follows));
    else if (!isSecret && sameAt(own.path, own.value, valueAt(unit, own.path))) dropPaths(uid, [own.path]);
    // Новая правка была против значения, которого после возврата нет
    else keepMine(uid, own.path, valueAt(unit, own.path));
  }
  return isWhole;
}

/** false — в плане шага нет, и вернуть его нельзя. */
function putStep(step: DraftStep, unit: Unit | undefined): boolean {
  const { owner, op, item } = step;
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
