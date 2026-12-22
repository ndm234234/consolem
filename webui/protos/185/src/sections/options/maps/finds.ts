import type { System } from "../../../core/kinds/system";
import { asFields } from "../../../form/schema";
import { knownProviders } from "./model";

/** Знает ли система нескольких поставщиков карт. Нет — страница показывает прежние опции домена. */
export const hasProviders = (kinds: System["kinds"]) =>
  [...kinds.values()].some(
    (k) => k.implements?.includes("core.domain/1") && knownProviders(asFields(k.schema)).length > 0,
  );

/** Поля поставщиков для общего поиска. */
export const MAPS_FINDS = [
  "maps.title",
  "maps.find.key",
  "maps.tiles",
  "maps.search",
  "opt.zoom",
  "maps.find.center",
  "maps.find.layers",
] as const;
