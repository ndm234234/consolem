import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { launchFields } from "../../../form/work/launch";
import type { Section } from "../../../ui/Sections";
import { LaunchFields } from "./LaunchFields";

/** Свойства сценария, которые карточка показывает по-своему: ход и поля запуска */
export const SCENARIO_OWN = ["scenarioId", "paramsSchema"];

/** Секция «Что задают при запуске»; вид без таких полей её не имеет. */
export function useLaunchSection(unit: Unit, schema: FieldSchema): Section[] {
  const t = useT();
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], ["properties", "paramsSchema"]));
  if (!schema.properties?.["paramsSchema"]) return [];
  return [
    {
      id: "launch",
      title: t("work.launch"),
      sum: t("work.fields", { n: launchFields(value).length }),
      body: <LaunchFields unit={unit} />,
    },
  ];
}
