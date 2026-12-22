import type { Unit } from "../../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../../../form/schema";
import type { Section } from "../../../ui/Sections";

/** Свойства сценария, которые карточка показывает по-своему: ход и поля запуска */
export const SCENARIO_OWN = ["scenarioId", "paramsSchema"];

/** Секция «Что задают при запуске» скрыта для сценариев в прототипе 184. */
export function useLaunchSection(unit: Unit, schema: FieldSchema): Section[] {
  const hidden = Boolean(unit.uid) || Boolean(schema.properties?.["paramsSchema"]);
  return hidden ? [] : [];
}
