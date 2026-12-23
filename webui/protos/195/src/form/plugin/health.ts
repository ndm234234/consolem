import type { Unit } from "../../core/api/gen/contract.schemas";

/** Что система говорит о плагине; unsaid — о состоянии она не сказала. */
export type PluginState = "run" | "off" | "license" | "failed" | "nodata" | "unsaid";
interface Health {
  state: PluginState;
  /** Причина словами плагина */
  why: string;
  /** Свойство, из-за которого плагин не работает */
  field: string | null;
}

/** Работает ли плагин: условие Ready объекта (api/BACKEND.md, «Состояние плагина»). */
export function pluginHealth({ status, properties }: Pick<Unit, "status" | "properties">): Health {
  const ready = status?.conditions?.find((c) => c.type === "Ready");
  const why = (ready?.message ?? "").replace(/[.\s]+$/, "");
  const field = /^\/properties\/([^/]+)/.exec(ready?.fields?.[0] ?? "")?.[1] ?? null;
  const say = (state: PluginState): Health => ({ state, why, field });
  if (properties["enabled"] === false) return say("off");
  if (ready?.status === "unknown") return say("nodata");
  if (status?.observed?.["licenseExceeded"] === true || ready?.reason === "LicenseExceeded") return say("license");
  if (!ready) return say("unsaid");
  return say(ready.status === "true" ? "run" : ready.reason === "Disabled" ? "off" : "failed");
}

export const DOTS: Readonly<Record<PluginState, string>> = {
  run: "st-run",
  off: "st-off",
  license: "st-license",
  failed: "st-nosignal",
  nodata: "st-all",
  unsaid: "st-all",
};
