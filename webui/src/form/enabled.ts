import type { Unit } from "../core/api/gen/contract.schemas";
import { shown, type Draft } from "../core/draft/draft";
import { isWritable } from "../core/kinds/abilities";
import type { System } from "../core/kinds/system";
import { asFields, isReadOnly } from "./schema";

export const ENABLED = ["properties", "enabled"];

/** Объект включён, с учётом черновика. */
export const isOn = (unit: Unit, draft: Draft | undefined) => shown(unit, draft, ENABLED) !== false;

/** Объект можно включать и выключать. */
export function canSwitch({ kinds, can }: Pick<System, "kinds" | "can">, unit: Unit): boolean {
  const field = asFields(kinds.get(unit.kind)?.schema).properties?.["enabled"];
  if (!can("patchUnit") || !field || isReadOnly(field)) return false;
  return isWritable(unit, "enabled");
}
