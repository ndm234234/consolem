import { shown } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { ENABLED } from "./enabled";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isPlugin } from "../core/kinds/plugin";
import { useSystem } from "../core/kinds/SystemProvider";
import { pluginHealth, saysHealth } from "./plugin/health";

/** Плашка состояния: «Включён · есть сигнал». */
export function UnitBadge({ unit }: { unit: Unit }) {
  const t = useT();
  const plugin = isPlugin(useSystem(), unit.kind);
  // Выключатель виден сразу, до применения
  const enabled = useDrafts((s) => shown(unit, s.drafts[unit.uid], ENABLED));
  const { link, observed } = unit.status ?? {};
  const { fault, licenseExceeded, disabledByRuleId } = observed ?? {};
  if (plugin && saysHealth(unit)) return <PluginBadge unit={unit} on={enabled !== false} />;
  const license = licenseExceeded === true;
  const on = enabled !== false && !disabledByRuleId && !license;
  const lost = on && link === "offline";
  const why = fault === "auth" || fault === "conn" || fault === "drv" ? `: ${t(`badge.fault.${fault}`)}` : "";
  const parts: string[] = [];
  if (disabledByRuleId) parts.push(t("badge.byRule"));
  else if (enabled !== undefined) parts.push(t(on ? "badge.on" : "badge.off"));
  if (lost) parts.push(t("badge.lost") + why);
  else if (on && link === "online") parts.push(t("badge.online"));
  if (license) parts.push(t("badge.license"));
  if (!parts.length) return null;
  const bad = !on || lost;
  return <span className={bad ? "bd off" : "bd"}>{parts.join(" · ")}</span>;
}

/** Плагин: «Включён · работает». Только что включили — работает ли он, станет известно после «Применить». */
function PluginBadge({ unit, on }: { unit: Unit; on: boolean }) {
  const t = useT();
  const { state } = pluginHealth(unit);
  const said = on && state !== "off" && state !== "unsaid" ? t(`plugin.state.${state}`) : "";
  const good = on && (state === "run" || state === "off" || state === "unsaid");
  return (
    <span className={good ? "bd" : "bd off"}>
      {[t(on ? "badge.on" : "badge.off"), said].filter(Boolean).join(" · ")}
    </span>
  );
}
