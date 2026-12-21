import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { withCardWords } from "../../core/kinds/cardMenu";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNames } from "../../form/RefField";
import { asFields } from "../../form/schema";
import { useFieldText } from "../../form/useFieldText";
import { useValueText } from "../../form/useValueText";
import type { Change } from "./plan";

interface Said {
  text: string;
  /** Что ещё произойдёт */
  after?: string;
}
/** Шаг плана словами: «Режим записи «Всегда»». */
export function useStepText(units: readonly Unit[], change: Change) {
  const t = useT();
  const text = useText();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const system = useSystem();
  const { kinds } = system;
  const { values, addTo, addMore = [], removeFrom, addDetector, action } = change;
  const { archiveId, recordScheduleId, recordMode, preRecordSec } = values;
  const names = useNames(
    [archiveId, recordScheduleId, addTo, ...addMore, removeFrom].filter((v) => typeof v === "string"),
  );
  const kind = kinds.get(units[0]?.kind ?? "");
  const fields = asFields(kind?.schema).properties ?? {};
  return (step: string): Said => {
    if (step.startsWith("addTo:"))
      return { text: t("bulk.step.addTo", { name: names.get(step.slice("addTo:".length)) ?? "" }) };
    switch (step) {
      case "name":
        return { text: t("bulk.step.template") };
      case "removeFrom":
        return { text: t("bulk.step.removeFrom", { name: names.get(removeFrom ?? "") ?? "" }) };
      case "addDetector":
        return { text: t("bulk.step.addDetector", { name: addDetector?.name ?? "" }), after: t("bulk.after.zones") };
      case "action":
        return { text: text(kind?.actions?.find((a) => a.id === action)?.label) || (action ?? "") };
      case "enabled":
        return { text: t(values["enabled"] === false ? "bulk.disable" : "bulk.enable") };
      case "login":
        return { text: t("bulk.access"), after: t("bulk.after.reconnect") };
      case "video": {
        const list = (["res", "fps"] as const).filter((f) => f in values).map((f) => t(`bulk.step.${f}`));
        return { text: t("bulk.step.video", { list: list.join(", ") }), after: t("bulk.after.reopen") };
      }
      case "archiveId":
        return typeof archiveId === "string"
          ? {
              text: t("bulk.step.archive", { name: names.get(archiveId) ?? "" }),
              ...(recordMode === undefined && { after: t("bulk.after.archive") }),
            }
          : { text: t("bulk.step.noArchive"), after: t("bulk.after.noArchive") };
      case "recordMode":
        return {
          text: t("bulk.step.mode", {
            name:
              recordMode === "none" && archiveId !== null
                ? t("scam.byRule")
                : valueText(fields["recordMode"] ?? {}, recordMode),
          }),
        };
      case "preRecordSec":
        return { text: t("bulk.step.pre", { n: Number(preRecordSec) }) };
    }
    const schema = withCardWords(system, kind?.kind ?? "", step, fields[step] ?? {}, t, text);
    const value = values[step];
    const said = typeof value === "string" ? (names.get(value) ?? value) : value;
    return { text: `${fieldText.label(step, schema)}: ${valueText(schema, said)}` };
  };
}
