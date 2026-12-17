import { isRecord } from "../../core/draft/draft";
import type { Text, Unit } from "../../core/api/gen/contract.schemas";
import { isOffline } from "./values";

/** Набор водяного знака сервера (vms.domain.video/1, watermarkPresets). */
export interface Preset {
  id: string;
  label: Text;
  opacity: number;
  textHeightPx: number;
  verticalGapPx: number;
  horizontalGapPx: number;
  rotateDeg: number;
}

const num = (v: unknown) => (typeof v === "number" ? v : 0);

/** Наборы, которые домен отдаёт; чего нет — пустой список. */
export function presetsOf(domain: Unit | undefined): Preset[] {
  // Список наборов домен сообщает в состоянии (status.observed), не в свойствах
  const list = domain?.status?.observed?.["watermarkPresets"];
  if (!Array.isArray(list)) return [];
  return list.flatMap((p: unknown): Preset[] => {
    if (!isRecord(p) || typeof p["id"] !== "string" || !isRecord(p["label"])) return [];
    const { key, text } = p["label"];
    return [
      {
        id: p["id"],
        label: { text: typeof text === "string" ? text : p["id"], ...(typeof key === "string" && { key }) },
        opacity: num(p["opacity"]),
        textHeightPx: num(p["textHeightPx"]),
        verticalGapPx: num(p["verticalGapPx"]),
        horizontalGapPx: num(p["horizontalGapPx"]),
        rotateDeg: num(p["rotateDeg"]),
      },
    ];
  });
}

/** Наборы для списка опции: у первого домена на связи, который их отдаёт, иначе — у любого. */
export function knownPresets(domains: readonly Unit[]): Preset[] {
  const able = domains.filter((d) => presetsOf(d).length);
  return presetsOf(able.find((d) => !isOffline(d)) ?? able[0]);
}
/** Где вид можно посмотреть и записать: домены на связи, которые отдают наборы. */
export const watermarkDomains = (domains: readonly Unit[]) =>
  domains.filter((d) => !isOffline(d) && presetsOf(d).length);
