import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { isRecord } from "../../../core/draft/draft";
import { compareText } from "../../../core/i18n/compare";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { asFields } from "../../../form/schema";

/** Что домен камеры разрешает закладке: категории и наибольшая длина в часах. Нет предела — система его не объявила. */
export function useMarkOptions(unit: Unit) {
  const { kinds } = useSystem();
  const domain = useDomains().data?.find((d) => d.uid === unit.domainId);
  const saved = domain?.properties["bookmarks"];
  const own = isRecord(saved) ? saved : {};
  const list = isRecord(own["categories"]) ? own["categories"] : {};
  const categories = Object.entries(list)
    .flatMap(([id, c]) => (isRecord(c) && typeof c["name"] === "string" ? [{ id, label: c["name"] }] : []))
    .toSorted((a, b) => compareText(a.label, b.label, true));
  const schema = asFields(kinds.get(domain?.kind ?? "")?.schema).properties?.["bookmarks"]?.properties?.["maxHours"];
  const hours = own["maxHours"] ?? schema?.default;
  return { categories, maxHours: typeof hours === "number" ? hours : undefined };
}
