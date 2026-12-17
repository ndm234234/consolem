import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { denialOf, partDenial } from "../core/kinds/rights";
import { useSystem } from "../core/kinds/SystemProvider";
import { useDenialText } from "../core/kinds/useDenialText";

/** Почему вошедший не может изменить объект и что на этой вкладке он всё же меняет. */
export function DeniedNote({ unit, tab }: { unit: Unit; tab: string }) {
  const t = useT();
  const system = useSystem();
  const why = useDenialText();
  const camera = isOf(system, unit.kind, "vms.camera/1");
  const denial = denialOf(unit, "edit");
  const part = camera && tab === "rec" ? partDenial(unit) : undefined;
  if (!denial && !part) return null;
  const but =
    camera && denial
      ? tab === "det" && system.allows("DETECTORS_SETUP")
        ? t("rights.but.detectors")
        : tab === "rec" && denial.except
          ? t("rights.but.record")
          : ""
      : "";
  return (
    <div className="nt" role="note">
      {denial ? why(denial) : part && why(part, "record")} {but}
    </div>
  );
}
