import type { RuleTarget, Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { without, type UnitStep } from "../model";
import { commandsOf, sameParams } from "./unitSpec";

const same = (a: RuleTarget | null, b: RuleTarget | null) => JSON.stringify(a) === JSON.stringify(b);
const has = (list: unknown, x: unknown) => Array.isArray(list) && list.includes(x);

/**
 * Параметры шага «Команда» после выбора цели (прототип 177, F251). Цель та же — параметры те же. Другая —
 * команда остаётся, если она есть у каждой новой единицы, а её параметры — если их описание их знает.
 * Область и «Устройство из события» заранее не известны: команду выбирают заново.
 */
export function commandFor(step: UnitStep, target: RuleTarget | null, units: readonly Unit[]): UnitStep["params"] {
  const { params } = step;
  if (same(step.target, target)) return params;
  const bare = without(params, "parameters");
  const none = without(bare, "operation");
  const op = params["operation"];
  const known = target?.include.every((i) => i.area === undefined && units.some((u) => u.uid === i.uid));
  if (!known || target?.fromEvent || units.length === 0) return none;
  if (!units.every((u) => has(u.properties["operations"], op))) return none;
  const described = units.map((u) => commandsOf(u.properties["commands"]).find((c) => c.id === op)?.params ?? []);
  const [first = []] = described;
  const values = isRecord(params["parameters"]) ? Object.keys(params["parameters"]) : [];
  const fits = described.every((p) => sameParams(p, first)) && values.every((k) => first.some((p) => p.key === k));
  return fits ? params : bare;
}
