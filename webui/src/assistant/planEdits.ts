import type { QueryClient } from "@tanstack/react-query";
import type { AssistPlanItem, Unit, UnitPatch } from "../core/api/gen/contract.schemas";
import { editsOf, plan, same, samePatch, valueAt, type Draft, type Edit, samePath } from "../core/draft/draft";
import { drafts, editUnit, isTaken, useDrafts } from "../core/draft/drafts";
import { pathDenial } from "../core/kinds/rights";
import { unitQuery } from "../core/units/queries";

const holds = (draft: Draft | undefined, edit: Edit) =>
  draft?.edits.some((e) => samePath(e.path, edit.path) && same(e.value, edit.value)) === true;

const readUnit = (client: QueryClient, uid: string) => client.query({ ...unitQuery(uid), staleTime: 0 });

/** Положить план в черновик: дальше он такой же, как правка руками. Ответ — объекты, которые вошедший менять не может. */
export async function draftPlan(client: QueryClient, items: readonly AssistPlanItem[]): Promise<Unit[]> {
  const units = await Promise.all(items.map((i) => readUnit(client, i.uid)));
  const denied = new Set<Unit>();
  items.forEach((item, i) => {
    const unit = units[i];
    if (unit)
      for (const { path, value } of editsOf(item.patch))
        if (pathDenial(unit, path)) denied.add(unit);
        else editUnit(unit, path, value);
  });
  return [...denied];
}
/** Снять план из черновика; что человек поменял сам, остаётся. */
export function undraftPlan(items: readonly AssistPlanItem[]) {
  for (const { uid, patch } of items)
    for (const edit of editsOf(patch)) {
      const draft = drafts.getState().drafts[uid];
      if (draft && holds(draft, edit)) editUnit(draft.base, edit.path, valueAt(draft.base, edit.path));
    }
}
/** Объекты плана, в которых уже есть чужие плану правки. */
export function hasOwnEdits(items: readonly AssistPlanItem[]): boolean {
  const all = drafts.getState().drafts;
  return items.some(({ uid, patch }) => {
    const planned = editsOf(patch);
    return all[uid]?.edits.some((e) => planned.some((p) => samePath(p.path, e.path) && !same(p.value, e.value)));
  });
}
/** План лежит в черновике. */
export function useDrafted(items: readonly AssistPlanItem[]): boolean {
  return useDrafts((s) => items.some(({ uid, patch }) => editsOf(patch).some((e) => holds(s.drafts[uid], e))));
}
/** Из плана в черновике есть что применять: принятое сервером он применит сам. */
export function useUnapplied(items: readonly AssistPlanItem[]): boolean {
  return useDrafts((s) =>
    items.some(({ uid, patch }) => editsOf(patch).some((e) => holds(s.drafts[uid], e) && !isTaken(s.accepted[uid], e))),
  );
}
/** План записан: на сервере все его значения. Секрета сервер не показывает. */
export async function isApplied(client: QueryClient, items: readonly AssistPlanItem[]): Promise<boolean> {
  const units = await Promise.all(items.map((i) => readUnit(client, i.uid)));
  return items.every(({ patch }, i) => {
    const unit = units[i];
    return unit !== undefined && leftOf(unit, patch).length === 0;
  });
}
function leftOf(unit: Unit, patch: UnitPatch) {
  const edits = editsOf(patch).filter((e) => unit.secrets?.[e.path.at(-1) ?? ""] === undefined);
  return plan({ base: unit, edits }, unit);
}

/** Одно и то же у нескольких объектов: такой план ложится в карточку выборки. */
export function sharedValues([first, ...rest]: readonly AssistPlanItem[]): Record<string, unknown> | null {
  if (!first || !rest.length || !rest.every((i) => samePatch(i.patch, first.patch))) return null;
  const { properties, ...top } = first.patch;
  const simple = (v: unknown) => v !== null && typeof v !== "object";
  return properties && !Object.keys(top).length && Object.values(properties).every(simple) ? properties : null;
}
