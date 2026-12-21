import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { getTreeChildren, getUnit, listUnits } from "../api/gen/contract";
import type { GetTreeChildren200, ListUnitsParams, TreeNode, Unit } from "../api/gen/contract.schemas";

export const unitKey = (uid: string) => ["unit", uid] as const;
/** Объект целиком: открытая карточка. */
export const unitQuery = (uid: string) => queryOptions({ queryKey: unitKey(uid), queryFn: () => getUnit(uid) });

/** Объекты под объектом, все виды. */
export const childrenKey = (uid: string) => ["unit", uid, "children"] as const;
export const childrenQuery = (uid: string) =>
  queryOptions({
    queryKey: childrenKey(uid),
    queryFn: ({ client }) =>
      allPages(async (page) => {
        const read = await listUnits({ parentId: uid, limit: 1000, ...page });
        // Каждый — ещё и сам по себе: поток событий обновляет объекты по одному
        for (const u of read.items) client.setQueryData(unitKey(u.uid), u);
        return read;
      }),
  });

/** Список целиком: все страницы подряд. */
export async function allPages<T>(read: (page: { cursor?: string }) => Promise<{ items: T[]; nextCursor?: string }>) {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await read(cursor === undefined ? {} : { cursor });
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return out;
}

/** Ветка дерева: дети узла id в раскладке; id null — верхний уровень. */
export interface BranchRef {
  layout: string;
  id: string | null;
  /** Группа, которой на сервере нет: её объекты — отбором GET /units */
  units?: ListUnitsParams;
  /** После отбора units — ещё объекты этих видов прямо под каждым сервером домена units.domainId («Службы», как в старой) */
  underServers?: string;
}
export const branchKey = (layout: string, id: string | null) => ["tree", layout, id] as const;
const BRANCH_PAGE = 200;

/** Страница ветки. */
export async function readBranch(
  { layout, id, units, underServers }: BranchRef,
  cursor: string | null,
): Promise<GetTreeChildren200> {
  if (underServers && units) return readWithServers(units, underServers, cursor);
  const page = { limit: BRANCH_PAGE, ...(cursor !== null && { cursor }) };
  if (!units) return getTreeChildren({ layout, ...page, ...(id !== null && { parentId: id }) });
  const { items, nextCursor, unavailable } = await listUnits({ ...units, ...page });
  return { items: items.map(unitNode), ...(nextCursor && { nextCursor }), ...(unavailable && { unavailable }) };
}

/** Отбор units страницами, потом — объекты видов kind под каждым сервером домена. Курсор {at, c}: at < 0 — ещё отбор. */
async function readWithServers(
  units: ListUnitsParams,
  kind: string,
  cursor: string | null,
): Promise<GetTreeChildren200> {
  const at = cursor === null ? { at: -1, c: null } : (JSON.parse(cursor) as { at: number; c: string | null });
  if (at.at < 0) {
    const { items, nextCursor, unavailable } = await listUnits({
      ...units,
      limit: BRANCH_PAGE,
      ...(at.c !== null && { cursor: at.c }),
    });
    if (nextCursor || items.length >= BRANCH_PAGE)
      return {
        items: items.map(unitNode),
        nextCursor: JSON.stringify(nextCursor ? { at: -1, c: nextCursor } : { at: 0, c: null }),
        ...(unavailable && { unavailable }),
      };
    // Отбор кончился, место на странице есть: сразу службы серверов
    const rest = await readWithServers(units, kind, JSON.stringify({ at: 0, c: null }));
    return { ...rest, items: [...items.map(unitNode), ...rest.items], ...(unavailable && { unavailable }) };
  }
  const servers = await allPages((page) =>
    listUnits({ implements: "vms.server/1", ...(units.domainId && { domainId: units.domainId }), ...page }),
  );
  // Серверы пачками, пока страница не наберётся, как в старой
  const items: TreeNode[] = [];
  let end = at.at;
  while (end < servers.length && items.length < BRANCH_PAGE) {
    const part = servers.slice(end, end + SERVERS_PER_PAGE);
    const lists = await Promise.all(
      part.map(({ uid }) => allPages((page) => listUnits({ parentId: uid, kind, limit: BRANCH_PAGE, ...page }))),
    );
    items.push(...lists.flat().map(unitNode));
    end += part.length;
  }
  return { items, ...(end < servers.length && { nextCursor: JSON.stringify({ at: end, c: null }) }) };
}
const SERVERS_PER_PAGE = 20;

/** Ветка страницами. Пустая страница с живым nextCursor законна: читаем дальше. */
export const branchQuery = (ref: BranchRef) =>
  infiniteQueryOptions({
    queryKey: branchKey(ref.layout, ref.id),
    // Что в группе консоли — потоку событий: сервер о такой группе не сообщает (livePlaces.ts)
    meta: { units: ref.units, underServers: ref.underServers },
    queryFn: async ({ pageParam }) => {
      let page = await readBranch(ref, pageParam);
      while (!page.items.length && page.nextCursor) page = await readBranch(ref, page.nextCursor);
      return page;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? null,
  });

export function unitNode({
  uid,
  kind,
  name,
  parentId,
  domainId,
  version,
  status,
  properties,
  hasChildren,
}: Unit): TreeNode {
  return {
    id: uid,
    kind,
    name,
    parentId,
    hasChildren: hasChildren ?? false,
    unit: {
      uid,
      kind,
      name,
      parentId,
      version,
      brief: properties,
      ...(domainId !== undefined && { domainId }),
      ...(status?.link && { status: { link: status.link, observed: observedBrief(status.observed) } }),
    },
  };
}

/** Что из наблюдаемого несёт строка дерева. */
export function observedBrief(observed: unknown) {
  const { fault, licenseExceeded } = (observed ?? {}) as { fault?: string; licenseExceeded?: true };
  return { ...(fault && { fault }), ...(licenseExceeded && { licenseExceeded }) };
}
