import { useId } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { ChangedAt } from "./ChangedMark";
import { canSwitch, ENABLED, isOn } from "./enabled";
import { Switch, SwitchNote } from "./Field";
import { UnitBadge } from "./UnitBadge";

interface Props {
  unit: Unit;
  disabled?: boolean;
  /** Без состояния: оно уже видно */
  bare?: boolean;
  /** Что ещё сделать вслед */
  onSwitch?: (on: boolean) => void;
}
/** Состояние объекта и переключатель «Включён». */
export function EnabledLine({ unit, disabled = false, bare = false, onSwitch }: Props) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const on = useDrafts((s) => isOn(unit, s.drafts[unit.uid]));
  return (
    <>
      {!bare && <UnitBadge unit={unit} />}
      {canSwitch(system, unit) && (
        <div className="ln ln-sw">
          <div>
            <span id={id}>{t("cam.enabled")}</span>
            <SwitchNote id={`${id}note`}>
              <ChangedAt unit={unit} path={ENABLED} />
            </SwitchNote>
          </div>
          <Switch
            on={on}
            labelId={id}
            noteId={`${id}note`}
            disabled={disabled}
            onChange={() => {
              editUnit(unit, ENABLED, !on);
              onSwitch?.(!on);
            }}
          />
        </div>
      )}
    </>
  );
}
