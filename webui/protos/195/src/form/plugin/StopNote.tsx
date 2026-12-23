import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { Grow } from "../../ui/Grow";
import { Icon } from "../../ui/Icon";
import { isOn } from "../enabled";
import { useChildList } from "../useChildren";
import { pluginHealth } from "./health";

/** Что остановится, когда плагин выключат; null — его не выключают. */
export function useStopText(unit: Unit): string | null {
  const t = useT();
  const on = useDrafts((s) => isOn(unit, s.drafts[unit.uid]));
  const n = useChildList(unit.uid).length;
  const { state } = pluginHealth(unit);
  if (on || state === "off") return null;
  const { name } = unit;
  if (state === "failed" || state === "license") return t("plugin.stop.idle", { name });
  return n ? t("plugin.stop.with", { name, n }) : t("plugin.stop.alone", { name });
}

/** Под переключателем «Включён». */
export function StopNote({ unit }: { unit: Unit }) {
  const text = useStopText(unit);
  return (
    <div className="sf-wide" role="status">
      <Grow>
        {text !== null && (
          <div className="nt bk-warn">
            <Icon name="triangle-alert" /> {text}
          </div>
        )}
      </Grow>
    </div>
  );
}
