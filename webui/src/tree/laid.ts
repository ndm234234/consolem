import type { KindSelector, TreeLayout, UnitKind } from "../core/api/gen/contract.schemas";
import { groupsOf, layoutOf, type SliceId, type System } from "../core/kinds/system";

const fits = (what: KindSelector | undefined, { kind, implements: profiles = [] }: UnitKind) =>
  (!what?.kinds?.length && !what?.implements?.length) ||
  what.kinds?.includes(kind) === true ||
  what.implements?.some((p) => profiles.includes(p)) === true;

/** Бывает ли объект этого вида строкой раскладки: решает первое подходящее правило места. */
export function isLaid({ place, show, hide }: Pick<TreeLayout, "place" | "show" | "hide">, kind: UnitKind): boolean {
  if (!fits(show, kind) || (hide && fits(hide, kind))) return false;
  // Правило с условием решает не о всех объектах вида
  const rule = place.find((r) => fits(r.what, kind) && (r.by !== "none" || (r.root === undefined && !r.where)));
  return rule !== undefined && rule.by !== "none";
}

/** Стоит ли объект этого вида в раскладке: путь сервер даёт и тому, кого раскладка не показывает. */
export function standsIn({ kinds, layouts }: Pick<System, "kinds" | "layouts">, layout: string, code: string): boolean {
  const kind = kinds.get(code);
  const at = layouts.find((l) => l.id === layout);
  return !kind || !at || kind.implements?.includes("core.domain/1") === true || isLaid(at, kind);
}

/** Какие виды срез показывает, если разделов с деревом несколько: остальных поиск найдёт в других разделах. Раздел один — любые. */
export function laidIn({ trees, kinds }: System, slice: string): (kind: string) => boolean {
  if (trees.length < 2) return () => true;
  const layouts = trees.flatMap((tree) => {
    if (!tree.slices.some((s) => s === slice)) return [];
    const read = groupsOf(slice as SliceId, tree.layouts, kinds).map((group) => layoutOf(slice as SliceId, group));
    return tree.layouts.filter((l) => read.includes(l.id) || slice === `lay:${l.id}`);
  });
  return (code) => {
    const kind = kinds.get(code);
    return kind !== undefined && layouts.some((l) => isLaid(l, kind));
  };
}
