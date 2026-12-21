import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useFavorites } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { findUnits, unitsByIds, unitsQuery } from "../core/units/lists";
import { unitNode } from "../core/units/queries";
import { searchKinds, setPicked, setStatus, statusKinds, useTreeFilter } from "../tree/filter";
import { hasStatus } from "../tree/nodeStatus";
import { useFoundPlaces } from "../tree/useFound";
import { useTreeView } from "../tree/useTree";
import { kindIcon } from "../ui/kindIcon";
import { matches } from "../ui/pages";
import { toast } from "../ui/toasts";
import { usePlaceOf } from "./usePlaceOf";
import type { Target } from "./useSearchTargets";

const FOUND = 20;
const HIDDEN = 100;
const RECENT = 6;
/** Больше строк список поиска не показывает */
export const MOST = 40;
const NOT_IN_FOLDERS = ["vms.server/1", "vms.archive/1", "vms.volume/1"];
const LAST = ["core.folder/1", "vms.archive/1", "vms.volume/1"];

/** Папки, найденные по пути; known уже найдены. */
function byPath(q: string, folders: readonly Unit[], known: readonly Unit[]): Unit[] {
  const at = new Map(folders.map((f) => [f.uid, f]));
  const path = (f: Unit): string[] => {
    const above = at.get(f.parentId ?? "");
    return above ? [...path(above), f.name] : [f.name];
  };
  return folders.filter((f) => matches(q, ...path(f)) && !known.some((u) => u.uid === f.uid));
}

/** Объекты в списке поиска: недавние и найденные в других срезах. */
export function useObjectTargets(q: string, open: boolean): { recent: Target[]; found: Target[] } {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const { kinds, limits } = system;
  const { slice, group } = useTreeView();
  const steps = useNav((s) => s.steps);
  const go = useNav((s) => s.go);
  const favorites = useFavorites();
  const status = useTreeFilter((s) => s.status);
  const narrowed = useTreeFilter((s) => s.status !== null || s.picked !== null);

  const hardware = useNav((s) => s.place.app === "hw");
  // По папкам серверов и хранилищ в дереве нет
  const inTree = (hardware ? searchKinds(kinds, slice) : []).filter(
    (k) => group !== "folder" || !NOT_IN_FOLDERS.some((p) => isOf(system, k, p)),
  );
  // Отбор по состоянию прячет строки дерева: их найдёт только этот список
  const seen = status ? statusKinds(kinds, slice).filter((k) => inTree.includes(k)) : inTree;
  const elsewhere = searchKinds(kinds, "any").filter((k) => status !== null || !seen.includes(k));
  const inSight = (u: Unit) =>
    status !== null &&
    seen.includes(u.kind) &&
    hasStatus({ ...unitNode(u), implements: kinds.get(u.kind)?.implements ?? [] }, status);
  const found = useQuery({
    queryKey: ["units", "elsewhere", hardware && slice, group, q, status],
    enabled: open && q.length > 1 && elsewhere.length > 0,
    staleTime: 0,
    queryFn: ({ signal }) => findUnits({ q, kind: elsewhere.join(",") }, status ? HIDDEN : FOUND, signal),
  }).data;
  // Сервер ищет папку по имени, а человек — и по пути
  const folders = useQuery({
    ...unitsQuery({ implements: "core.folder/1" }),
    enabled: open && q.length > 1 && elsewhere.some((k) => isOf(system, k, "core.folder/1")),
  }).data;
  const ids = [...new Set(steps.toReversed().flatMap((s) => s.place.node ?? []))]
    .filter((id) => !favorites.some((f) => f.id === id))
    .slice(0, RECENT);
  const recent = useQuery({
    queryKey: ["units", "recent", ids.join(",")],
    enabled: open && !q && ids.length > 0,
    queryFn: () => unitsByIds(ids, limits.idsMax),
  }).data;

  const inRows = useFoundPlaces(slice);
  // Устройства, потом папки, потом хранилища
  const rank = (u: Unit) => LAST.findIndex((p) => isOf(system, u.kind, p));
  // Избранное в списке стоит своими строками. Лишнее отрезаем до чтения путей: папок бывает больше, чем idsMax
  const units =
    (q
      ? found &&
        [...found.filter((u) => !inSight(u)), ...byPath(q, folders ?? [], found)]
          .filter((u) => (!hardware || !inRows.includes(u.uid)) && !favorites.some((f) => f.id === u.uid))
          .toSorted((a, b) => rank(a) - rank(b))
          .slice(0, MOST)
      : recent) ?? [];
  const placeOf = usePlaceOf(units);
  const markOf = (u: Unit) =>
    isOf(system, u.kind, "vms.archive/1")
      ? t("search.mark.archive")
      : isOf(system, u.kind, "vms.volume/1")
        ? t("search.mark.volume")
        : isOf(system, u.kind, "core.folder/1")
          ? t("search.mark.folder")
          : text(kinds.get(u.kind)?.label) || t("search.mark.object");
  const targets = units.map((u): Target => ({
    id: u.uid,
    mark: markOf(u),
    title: u.name,
    sub: placeOf(u),
    icon: kindIcon(kinds.get(u.kind)?.icon ?? u.kind),
    go: () => {
      go({ app: "hw", node: u.uid, tab: "gen" }, { link: true });
      // Отбор спрятал бы то, ради чего сюда шли
      if (narrowed) {
        setStatus(null);
        setPicked(null);
        toast(t("search.filtersOff"));
      }
    },
  }));
  return q ? { recent: [], found: targets } : { recent: targets, found: [] };
}
