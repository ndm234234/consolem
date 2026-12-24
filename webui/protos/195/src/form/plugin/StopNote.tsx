import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { childrenQuery } from "../../core/units/queries";
import { Grow } from "../../ui/Grow";
import { Icon } from "../../ui/Icon";
import { isOn } from "../enabled";
import { pluginHealth } from "./health";

/** Что остановится, когда плагин выключат; null — его не выключают. */
export function useStopText(unit: Unit): string | null {
  const t = useT();
  const on = useDrafts((s) => isOn(unit, s.drafts[unit.uid]));
  const { state } = pluginHealth(unit);
  const idle = state === "failed" || state === "license";
  const stops = !on && state !== "off";
  const { data: under } = useQuery({ ...childrenQuery(unit.uid), enabled: stops && !idle });
  if (!stops) return null;
  const { name } = unit;
  if (idle) return t("plugin.stop.idle", { name });
  // Не прочитали — об объектах под плагином всё равно говорим: молчание читают как «их нет»
  if (!under) return t("plugin.stop.unread", { name });
  return under.length ? t("plugin.stop.with", { name, n: under.length }) : t("plugin.stop.alone", { name });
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
