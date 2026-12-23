import { findLanguage } from "../../core/i18n/languages";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useShownDomains } from "./useSettings";
import { knownPresets, type Preset } from "./watermark";
import type { Setting } from "./settings";
import { rangeText, unitOf } from "./values";

export const ZONES = ["Europe/Moscow", "Europe/Samara", "Asia/Yekaterinburg", "UTC"] as const;
const isZone = (v: unknown): v is (typeof ZONES)[number] => ZONES.some((z) => z === v);

const asText = (v: unknown) => (typeof v === "string" ? v : "");

/** Виды событий, которые бывают тревогой: код → название. */
export const eventNames = (kinds: System["kinds"], text: ReturnType<typeof useText>) =>
  new Map(
    [...kinds.values()]
      .flatMap((k) => k.events ?? [])
      .filter((e) => e.alarm !== false)
      .map((e) => [e.id, text(e.label) || e.id]),
  );

export interface Words {
  t: ReturnType<typeof useT>;
  text: ReturnType<typeof useText>;
  presets: readonly Preset[];
  kinds: System["kinds"];
}
/** Значение опции словами. */
export function settingText(
  { t, text, presets, kinds }: Words,
  { control }: Setting,
  value: unknown,
  empty = t("opt.none"),
): string {
  if (control.type === "device" && value === "" && control.none) return t(control.none);
  if (control.type === "number" && control.unset && value === null) return t(control.unset);
  if (value === undefined || value === null || value === "") return empty;
  if (control.type === "events" && Array.isArray(value)) {
    const names = eventNames(kinds, text);
    return value.map((id) => names.get(String(id)) ?? String(id)).join(", ") || t("copy.nothing");
  }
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
      return isZone(value) ? t(`opt.zone.${value}`) : asText(value);
    default:
      return asText(value);
  }
}

export function useSettingText() {
  const { kinds } = useSystem();
  const words = { t: useT(), text: useText(), presets: knownPresets(useShownDomains()), kinds };
  return (setting: Setting, value: unknown, empty?: string) => settingText(words, setting, value, empty);
}
