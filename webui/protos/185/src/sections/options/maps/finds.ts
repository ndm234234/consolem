import type { System } from "../../../core/kinds/system";
import { asFields } from "../../../form/schema";
import { isSupported, knownProviders, schemaAt, type Provider, type ProviderId } from "./model";

/** Знает ли система нескольких поставщиков карт. Нет — страница показывает прежние опции домена. */
export const hasProviders = (kinds: System["kinds"]) =>
  [...kinds.values()].some(
    (k) => k.implements?.includes("core.domain/1") && knownProviders(asFields(k.schema)).length > 0,
  );

/** Карточка страницы, которую подсвечивает переход. */
export type MapsCard = "list" | "main" | "view" | "search";
/** Поля поставщиков для общего поиска: id — место в адресе, field — поле, которое есть не у каждого поставщика. */
export const MAPS_FINDS = [
  { id: "maps.list", label: "maps.title", card: "list" },
  { id: "maps.key", label: "maps.find.key", card: "main" },
  { id: "maps.tiles", label: "maps.tiles", card: "main", field: "tileUrl" },
  { id: "maps.search", label: "maps.search", card: "search", field: "geocodingUrl" },
  { id: "maps.zoom", label: "opt.zoom", card: "view" },
  { id: "maps.center", label: "maps.find.center", card: "view" },
  { id: "maps.layers", label: "maps.find.layers", card: "view", field: "layers" },
] as const satisfies readonly { id: string; label: string; card: MapsCard; field?: string }[];
type Find = (typeof MAPS_FINDS)[number];
export const mapsFind = (option: string | undefined): Find | undefined => MAPS_FINDS.find((f) => f.id === option);

/** У какого поставщика искомое поле есть: сначала тот, что уже открыт. */
export function providerFor(find: Find, providers: readonly Provider[], open: string): ProviderId | undefined {
  if (find.card === "list") return undefined;
  const field = "field" in find ? find.field : "name";
  const fit = providers.filter((p) => isSupported(p) && !p.edit?.removed && schemaAt(p.schema, field));
  return (fit.find((p) => p.id === open) ?? fit[0])?.id;
}
