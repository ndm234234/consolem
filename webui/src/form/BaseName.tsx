import { useId } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { canRename, hasAbility, isOf } from "../core/kinds/abilities";
import { denialOf, pathDenial } from "../core/kinds/rights";
import { useDenialText } from "../core/kinds/useDenialText";
import { useSystem } from "../core/kinds/SystemProvider";
import { NameField } from "./NameField";

/** Имя в «Все параметры»: то же поле, что в карточке. Сменить имя нельзя — только показ и причина. */
export function BaseName({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const denialText = useDenialText();
  const id = useId();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  // Имя тома — его место: его меняет место тома в карточке тома
  const volume = isOf(system, unit.kind, "vms.volume/1");
  if (!volume && canRename(system, unit)) return <NameField unit={unit} />;
  const name = shown(unit, draft, ["name"]);
  const denial = denialOf(unit, "edit") ?? pathDenial(unit, ["name"]);
  const why = volume
    ? t("card.nameNote.volume")
    : denial
      ? denialText(denial)
      : !system.can("patchUnit") && !system.can("createOperation")
        ? t("tree.menu.noPatch")
        : hasAbility(system, unit.kind, "rename")
          ? t("tree.menu.noRename")
          : t("tree.menu.noRenameKind");
  return (
    <div>
      <label htmlFor={id}>{t("card.name")}</label>
      <input
        id={id}
        type="text"
        readOnly
        disabled
        value={typeof name === "string" ? name : unit.name}
        aria-describedby={`${id}n`}
      />
      <small className="sub" id={`${id}n`}>
        {why}
      </small>
    </div>
  );
}
