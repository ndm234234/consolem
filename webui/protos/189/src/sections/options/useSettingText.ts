import { findLanguage } from "../../core/i18n/languages";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useShownDomains } from "./useSettings";
import { knownPresets } from "./watermark";
import type { Setting } from "./settings";
import { rangeText, unitOf } from "./values";

export const ZONES = ["Europe/London", "Europe/Berlin", "America/New_York", "UTC"] as const;
const ZONE_NAMES: Record<(typeof ZONES)[number], string> = {
  "Europe/London": "London (UTC+0)",
  "Europe/Berlin": "Berlin (UTC+1)",
  "America/New_York": "New York (UTC−5)",
  UTC: "UTC",
};
const isZone = (v: unknown): v is (typeof ZONES)[number] => ZONES.some((z) => z === v);

const asText = (v: unknown) => (typeof v === "string" ? v : "");

/** Значение опции словами. */
export function useSettingText() {
  const t = useT();
  const text = useText();
  const presets = knownPresets(useShownDomains());
  return ({ control }: Setting, value: unknown, empty = t("opt.none")): string => {
    if (control.type === "device" && value === "" && control.none) return t(control.none);
    if (value === undefined || value === null || value === "") return empty;
    if (Array.isArray(value)) return value.map(rangeText).join(", ") || t("copy.nothing");
    switch (control.type) {
      case "bool":
        return t(value === true ? "common.on" : "common.off");
      case "secret":
        return "••••";
      case "point": {
        const { lat, lon } = value as { lat: number; lon: number };
        return `${String(lat)}, ${String(lon)}`;
      }
      case "duration": {
        const unit = unitOf(Number(value));
        return `${String(Number(value) / unit)} ${t(`opt.unit.${unit}`)}`;
      }
      case "number":
        if (control.off && !Number(value)) return t(control.off);
        return control.unit ? `${String(Number(value))} ${t(control.unit)}` : String(Number(value));
      case "select": {
        const option = control.options.find(([v]) => v === value);
        return option ? t(option[1]) : asText(value);
      }
      case "watermark": {
        const preset = presets.find((p) => p.id === value);
        return preset ? text(preset.label) : asText(value);
      }
      case "language":
        return findLanguage(asText(value)).name;
      case "device":
        // Имени устройства по номеру не узнать
        return value === "default" ? t("opt.device.default") : "…";
      case "zone":
        return isZone(value) ? ZONE_NAMES[value] : asText(value);
      default:
        return asText(value);
    }
  };
}
