import { isRecord } from "../../core/draft/draft";
import type { ProfileCard } from "../../core/kinds/card";
import { GAUGE_NUMBERS, gaugeOf, levelOf, peopleOf, rodsOf } from "../../form/detectors/marks";
import { metaOf, pointsOf } from "../../form/detectors/zones";

type Words = NonNullable<ProfileCard["planWords"]>;
type T = Parameters<Words[string]>[1];

function zoneText(zone: Record<string, unknown>, t: T): string {
  const { name, description, frontEdge, crossing } = metaOf(zone);
  const points = pointsOf(zone["points"]).length;
  const way = (["in", "out", "both"] as const).find((w) => w === crossing);
  return [
    name && `«${name}»`,
    t("det.points", { n: points }),
    description,
    frontEdge !== null &&
      `${t("det.zone.f.frontEdge")}: ${t("det.zone.side", { from: frontEdge + 1, to: ((frontEdge + 1) % points) + 1 })}`,
    way && `${t("det.zone.f.crossing")}: ${t(`det.cross.${way}`)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Имя файла без папок. */
export const baseName = (path: unknown) => (typeof path === "string" ? (path.split(/[\\/]/).at(-1) ?? path) : "");

/** Зоны и фигуры кадра в плане: что изменилось, кроме места на кадре. Файлы классификации — именами. */
export const planWords: Words = {
  "ppeNets.classification": (files, t) =>
    (Array.isArray(files) ? files.filter(isRecord) : [])
      .map(({ file, invert }) =>
        invert === true ? t("det.act.ppeInvert", { file: baseName(file) }) : baseName(file) || "—",
      )
      .join(", ") || t("det.act.none"),
  zone: (zone, t) => (isRecord(zone) ? zoneText(zone, t) : "—"),
  extraZones: (zones, t) =>
    (Array.isArray(zones) ? zones.filter(isRecord) : [])
      .map((z) => `${t(z["type"] === "ex" ? "det.zone.addEx" : "det.zone.addIn")}: ${zoneText(z, t)}`)
      .join("; ") || "—",
  levelingRods: (levelingRods, t) =>
    rodsOf({ levelingRods })
      .map((r) => `${r.heightM} ${t("det.meters")}`)
      .join(", ") || "—",
  peopleZone: (peopleZone, t) => {
    const [a, b] = peopleOf({ peopleZone })?.entryDeg ?? [];
    return a === undefined ? "—" : `${t("det.people.in")}: ${a}°–${b}°`;
  },
  waterGauge: (waterGauge, t) => {
    const gauge = gaugeOf({ waterGauge });
    if (!gauge) return "—";
    const levels = (["eventLine", "warningLine"] as const).map(
      (part) => `${t(`det.water.level.${part}`)}: ${levelOf(gauge, gauge[part]) ?? "—"}`,
    );
    return [...levels, ...GAUGE_NUMBERS.map((n) => `${t(`det.water.n.${n}`)}: ${gauge[n]}`)].join(", ");
  },
};
