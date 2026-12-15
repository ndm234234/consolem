import { isRecord } from "../../core/draft/draft";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";

/** Подпись зон в списке: «Вся картинка», «Область», «2 области», «Зона и 1 исключение», «Линия и область». */
export function useZoneText() {
  const t = useT();
  const { kinds } = useSystem();
  return ({ kind, properties }: Pick<Unit, "kind" | "properties">): string => {
    if (!asFields(kinds.get(kind)?.schema).properties?.["zone"]) return "";
    const { zone, extraZones, zoneTo } = properties;
    const line = isRecord(zone) && (zone["shape"] === "line" || zone["shape"] === "polyline");
    if (!line && properties["detectorKind"] === "linecross") return t("cam.det.noLine");
    const extra = Array.isArray(extraZones) ? extraZones.filter(isRecord) : [];
    const ex = extra.filter((x) => x["type"] === "ex").length;
    const to = isRecord(zoneTo) && Array.isArray(zoneTo["points"]) && zoneTo["points"].length > 0;
    const n = (isRecord(zone) && !line ? 1 : 0) + extra.length - ex + (to ? 1 : 0);
    if (line) return n ? t("cam.det.lineAreas", { n }) : t("cam.det.line");
    // С исключениями область зовётся зоной, как в окне детектора
    if (ex) return t("cam.det.zonesEx", { n, ex });
    return n ? t("cam.det.areas", { n }) : t("cam.det.whole");
  };
}
