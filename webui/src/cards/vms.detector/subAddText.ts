import { isRecord } from "../../core/draft/draft";
import type { useT } from "../../core/i18n/I18n";
import { wayOf } from "../../form/detectors/direction";
import { isLine, newSubdetector, pointsOf } from "../../form/detectors/zones";

type T = ReturnType<typeof useT>;
type Values = Readonly<Record<string, unknown>>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const CLASS = ["person", "car", "bike"] as const;

/**
 * План нового поддетектора: «консоль добавит: Пересечение линии, направление: справа налево (A → B)».
 * Вид — всегда; остальное — только значения, которые отличаются от тех, с которыми поддетектор создан.
 */
export function subAddText(t: T, kindName: string, values: Values): string {
  const code = String(values["subdetectorKind"]);
  const start = newSubdetector(code);
  const changed = (...names: string[]) => names.some((n) => values[n] !== undefined && !same(values[n], start[n]));
  const num = (n: string) => (typeof values[n] === "number" ? values[n] : 0);
  const extra = Array.isArray(values["extraZones"]) ? values["extraZones"].filter(isRecord) : [];
  const parts = [kindName];
  if (code === "multi") {
    if (changed("rangeMode", "minObjects", "maxObjects"))
      parts.push(
        t(values["rangeMode"] === "out" ? "det.sub.add.rangeOut" : "det.sub.add.rangeIn", {
          from: num("minObjects") || 1,
          to: typeof values["maxObjects"] === "number" ? values["maxObjects"] : "∞",
        }),
      );
    const areas = extra.filter((z) => z["type"] === "in").length;
    if (areas) parts.push(t("det.sub.add.areas", { n: areas + 1 }));
    if (changed("cooldownSec")) parts.push(t("det.sub.add.cooldown", { n: num("cooldownSec") }));
    if (changed("confirmFrames")) parts.push(t("det.sub.add.frames", { n: num("confirmFrames") }));
  }
  if ((isLine(code) || code === "a2a") && changed("direction")) parts.push(directionText(t, code, values));
  if (code === "stripe" && changed("width")) parts.push(t("det.sub.add.width", { n: num("width") }));
  if ((code === "dwell" || code === "stop" || code === "abandoned") && changed("timeSec", "timeMode")) {
    const mode = values["timeMode"] === "lt" || values["timeMode"] === "eq" ? values["timeMode"] : "gt";
    parts.push(t(`det.sub.add.time.${mode}`, { n: num("timeSec") }));
  }
  if (code === "abandoned" && changed("lostObjectType")) {
    const lost = values["lostObjectType"];
    parts.push(t(`det.sub.add.lost.${lost === "left" || lost === "taken" ? lost : "any"}`));
  }
  const ex = extra.filter((z) => z["type"] === "ex").length;
  if (code !== "mask" && ex) parts.push(t("det.sub.add.ex", { n: ex }));
  if (changed("classes")) {
    const on = Array.isArray(values["classes"]) ? values["classes"] : [];
    const names = CLASS.filter((c) => on.includes(c)).map((c) => t(`det.class.${c}`));
    parts.push(t("det.sub.add.classes", { names: names.join(", ") || "—" }));
  }
  return t("det.sub.add", { list: parts.join(", ") });
}

function directionText(t: T, code: string, values: Values): string {
  const v = values["direction"] === "ab" || values["direction"] === "ba" ? values["direction"] : "both";
  if (code === "a2a") return t(`det.sub.add.dir.a2a.${v}`);
  if (v === "both") return t("det.sub.add.dir.both");
  const zone = values["zone"];
  const way = wayOf(isRecord(zone) ? pointsOf(zone["points"]) : null, v);
  const dir = v === "ab" ? "A → B" : "B → A";
  return way ? t(`det.sub.add.dir.${way}`, { dir }) : t("det.sub.add.dir.plain", { dir });
}
