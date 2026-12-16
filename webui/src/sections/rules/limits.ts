import type { Reference, UnitKind } from "../../core/api/gen/contract.schemas";
import { asFields, typeOf, type Entry, type FieldSchema } from "../../form/schema";
import { actionFields, systemKey } from "./catalog";
import { isBlank } from "./check/tools";
import { isUnitStep, type SystemStep, type UnitStep } from "./model";

/** Запись на время: ноль минут система не примет, хотя в схеме поля предел — 0 */
const isTimed = (duration: unknown) => duration !== "event" && duration !== "endEvent";

/** Поля действия, как их объявила система: у вида цели, а пока цель не одна — у всех видов с этой командой. */
export function declaredFields(
  kinds: ReadonlyMap<string, UnitKind>,
  reference: Reference | undefined,
  step: UnitStep | SystemStep,
  kind: string | undefined,
): Entry[] {
  if (isUnitStep(step))
    return actionFields(kinds, step.action, kind, step.params).fields.map(([id, schema]): Entry => [
      id,
      id === "minutes" && step.action === "record" && isTimed(step.params["duration"])
        ? { ...schema, minimum: Math.max(1, schema.minimum ?? 1) }
        : schema,
    ]);
  const own = reference?.ruleActions.find((a) => systemKey(a) === systemKey(step));
  return (own?.fields ?? []).map((f): Entry => [f.id, asFields(f.schema)]);
}

export const isNumeric = (schema: FieldSchema | undefined): schema is FieldSchema =>
  !!schema && ["integer", "number"].includes(typeOf(schema));

export type LimitError = "between" | "least" | "most" | "whole";
/** Число вне пределов схемы или дробное там, где нужно целое. Пустое поле — не число: о нём скажет проверка обязательных. */
export function limitError(schema: FieldSchema | undefined, value: unknown): LimitError | null {
  if (!isNumeric(schema) || isBlank(value)) return null;
  const { minimum: lo, maximum: hi } = schema;
  const n = Number(value);
  // Не число (NaN) не подходит ни под один предел
  if ((lo === undefined || n >= lo) && (hi === undefined || n <= hi))
    return typeOf(schema) === "integer" && !Number.isInteger(n) ? "whole" : null;
  return lo === undefined ? "most" : hi === undefined ? "least" : "between";
}
export const limitValues = ({ minimum, maximum }: FieldSchema) => ({ min: minimum ?? "", max: maximum ?? "" });
