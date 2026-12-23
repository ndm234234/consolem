import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { canDelete } from "../../../core/kinds/abilities";
import { denialOf } from "../../../core/kinds/rights";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { menuItem } from "../../../tree/menuItems";
import type { MenuEntry } from "../../../ui/Menu";
import { openDialog } from "../view";

/** Меню скрипта: у строки и у кнопки «Ещё». */
export function useScriptMenu(): (unit: Unit) => MenuEntry[] {
  const t = useT();
  const system = useSystem();
  return (unit) =>
    canDelete(system, unit.kind) && !denialOf(unit, "delete")
      ? [
          menuItem("delete", t("rules.delete"), () => openDialog({ type: "deleteScript", uid: unit.uid }), {
            danger: true,
          }),
        ]
      : [];
}
