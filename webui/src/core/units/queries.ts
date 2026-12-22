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
export interface BranchPage extends GetTreeChildren200 {
  /** Серверы, чьи объекты на этой странице (BranchRef.underServers) */
  servers?: string[];
}

/** Страница ветки. */
export async function readBranch(
  { layout, id, units, underServers }: BranchRef,
  cursor: string | null,
): Promise<BranchPage> {
  if (underServers && units) return readWithServers(units, underServers, cursor);
  const page = { limit: BRANCH_PAGE, ...(cursor !== null && { cursor }) };
  if (!units) return getTreeChildren({ layout, ...page, ...(id !== null && { parentId: id }) });
  const { items, nextCursor, unavailable } = await listUnits({ ...units, ...page });
  return { items: items.map(unitNode), ...(nextCursor && { nextCursor }), ...(unavailable && { unavailable }) };
}

/** Отбор units страницами, потом — объекты видов kind под каждым сервером домена. Курсор {at, c}: at < 0 — ещё отбор. */
async function readWithServers(units: ListUnitsParams, kind: string, cursor: string | null): Promise<BranchPage> {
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
  const uids = servers.map((s) => s.uid);
  // Серверы пачками, пока страница не наберётся, как в старой
  const items: TreeNode[] = [];
  let end = at.at;
  while (end < uids.length && items.length < BRANCH_PAGE) {
    const part = uids.slice(end, end + SERVERS_AT_ONCE);
    items.push(...(await readUnder(part, kind)).map(unitNode));
    end += part.length;
  }
  return {
    items,
    servers: uids.slice(at.at, end),
    ...(end < uids.length && { nextCursor: JSON.stringify({ at: end, c: null }) }),
  };
}
/** Сколько серверов спрашиваем за раз. */
export const SERVERS_AT_ONCE = 20;
/** Объекты видов kind прямо под каждым из серверов. */
const readUnder = async (servers: readonly string[], kind: string) =>
  (
    await Promise.all(
      servers.map((parentId) => allPages((page) => listUnits({ parentId, kind, limit: BRANCH_PAGE, ...page }))),
    )
  ).flat();

/** «Службы» (BranchRef.underServers) прямо в области и на этих серверах: остальные серверы не читаем. */
export async function readServices(
  { units, underServers }: Required<Pick<BranchRef, "units" | "underServers">>,
  servers: readonly string[],
): Promise<TreeNode[]> {
  const found = await Promise.all([
    allPages((page) => listUnits({ ...units, limit: BRANCH_PAGE, ...page })),
    readUnder(servers, underServers),
  ]);
  return found.flat().map(unitNode);
}

/** Ветка страницами. Пустая страница с живым nextCursor законна: читаем дальше. */
export const branchQuery = (ref: BranchRef) =>
  infiniteQueryOptions({
    queryKey: branchKey(ref.layout, ref.id),
    // Что в группе консоли — потоку событий: сервер о такой группе не сообщает (liveGroups.ts)
    meta: { units: ref.units, underServers: ref.underServers },
    // Закрытую группу консоли события не обновляют: читаем её каждый раз, когда открыли
    ...(ref.units && { staleTime: 0 }),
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
