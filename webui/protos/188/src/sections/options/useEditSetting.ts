import { useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { drafts, editUnit } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { editPolicy, withDraft } from "./optionsDraft";
import { pageLabel } from "./pages";
import type { Setting } from "./settings";
import { useDomainSchema } from "./useSettings";
import { useSettingText } from "./useSettingText";
import { nextOf, schemaOf } from "./values";

/** Правка опции — в общий черновик: на сервер она уходит из плана. У политики входа домены не важны. */
export function useEditSetting() {
  const t = useT();
  const client = useQueryClient();
  const textOf = useSettingText();
  const domain = useDomainSchema();
  return (setting: Setting, domains: readonly Unit[], value: unknown) => {
    if (setting.policy) {
      const label = t("opt.planField", { page: t(pageLabel(setting.page)), field: t(setting.label) });
      editPolicy(client, setting, value, { label, text: (v) => textOf(setting, v) });
      return;
    }
    for (const unit of domains) {
      const drafted = withDraft(unit, drafts.getState().drafts[unit.uid]);
      const next = nextOf(setting, unit, drafted, schemaOf(setting, domain), value);
      editUnit(unit, ["properties", ...(setting.property ?? [])], next);
    }
  };
}
