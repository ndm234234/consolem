import { useQueries, useQuery } from "@tanstack/react-query";
import { getTreeChildren, listUnits } from "../../core/api/gen/contract";
import type { RuleTarget } from "../../core/api/gen/contract.schemas";
import { referenceQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages } from "../../core/units/queries";
import { meetsMarks, ptzOnly, realKinds } from "./kindMarks";

export interface AreaUnit {
  uid: string;
  name: string;
  kind: string;
  link: string | undefined;
  /** Объект, под которым он стоит в области */
  under: string | null;
}
/** Цель пункта и виды, которые ему подходят; null — любые. */
export interface Slot {
  target: RuleTarget | null | undefined;
  kinds: readonly string[] | null;
}
interface Area {
  area: string;
  uid: string;
  kinds: readonly string[] | null;
}
const keyOf = ({ area, uid, kinds }: Area) => `${area}:${uid}|${kinds?.join() ?? "*"}`;

/** Объекты области: ветка раскладки, которую назвала система, или весь домен. */
async function readArea(
  { area, uid, kinds: marked }: Area,
  layout: string | undefined,
  idsMax: number,
): Promise<AreaUnit[]> {
  const kinds = marked && realKinds(marked);
  if (layout === undefined) {
    const read = await allPages((page) =>
      listUnits({
        ...(area === "domain" && { domainId: uid }),
        // Хранилище целиком — его тома (прототип 149, F269)
        ...(area === "archive" && { parentId: uid }),
        ...(kinds && { kind: kinds.join() }),
        limit: 1000,
        ...page,
      }),
    );
    return read
      .filter((u) => meetsMarks(marked, u.properties))
      .map((u) => ({ uid: u.uid, name: u.name, kind: u.kind, link: u.status?.link, under: u.parentId }));
  }
  const out = new Map<string, AreaUnit>();
  const seen = new Set([uid]);
  let level = [uid];
  while (level.length) {
    const read = await Promise.all(
      level.map((parentId) => allPages((page) => getTreeChildren({ layout, parentId, limit: 200, ...page }))),
    );
    level = [];
    for (const n of read.flat()) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.hasChildren) level.push(n.id);
      if (n.group || (kinds && !kinds.includes(n.kind))) continue;
      out.set(n.id, { uid: n.id, name: n.name, kind: n.kind, link: n.unit?.status?.link, under: n.parentId });
    }
  }
  if (!ptzOnly(marked)) return [...out.values()];
  // Узел раскладки свойств камеры не несёт: поворотность — по самим объектам
  const ids = [...out.keys()];
  const fit = new Set<string>();
  for (let i = 0; i < ids.length; i += idsMax) {
    const { items } = await listUnits({ ids: ids.slice(i, i + idsMax).join(), limit: idsMax });
    for (const u of items) if (meetsMarks(marked, u.properties)) fit.add(u.uid);
  }
  return [...out.values()].filter((u) => fit.has(u.uid));
}

/** Что сейчас входит в области: номер области → объекты. Пока не прочитано, области в ответе нет; ready — прочитаны все. */
export function useAreas(slots: readonly Slot[]) {
  const reference = useQuery(referenceQuery);
  const layouts: Readonly<Record<string, string>> = reference.data?.ruleTargets.areaLayouts ?? {};
  const { limits } = useSystem();
  const wanted = new Map<string, Area>();
  for (const { target, kinds } of slots)
    for (const { area, uid } of target?.include ?? [])
      if (area !== undefined) wanted.set(keyOf({ area, uid, kinds }), { area, uid, kinds });
  const list = [...wanted.values()];
  const read = useQueries({
    queries: list.map((a) => ({
      queryKey: ["units", "ruleArea", a.area, a.uid, a.kinds, layouts[a.area]],
      queryFn: () => readArea(a, layouts[a.area], limits.idsMax),
      staleTime: 60_000,
    })),
  });
  const found = new Map(list.map((a, i) => [keyOf(a), read[i]?.data]));
  const inside = (area: string, uid: string, kinds: readonly string[] | null): readonly AreaUnit[] | undefined =>
    found.get(keyOf({ area, uid, kinds }));
  return { inside, ready: !list.length || (!reference.isLoading && !read.some((r) => r.isLoading)) };
}
