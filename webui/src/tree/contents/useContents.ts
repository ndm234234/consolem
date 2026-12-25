import { useInfiniteQuery } from "@tanstack/react-query";
import { getTreeChildren, listUnits } from "../../core/api/gen/contract";
import type { ListUnitsParams, TreeNode } from "../../core/api/gen/contract.schemas";
import type { Draft } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allUnits } from "../../core/units/lists";
import { branchQuery, unitNode, type BranchRef } from "../../core/units/queries";
import { useNames } from "../../form/RefField";
import { useFolderPlan, type FolderMove } from "../folderMoves";
import { useMoved, withMoved } from "../movedUnits";
import { groupId } from "../shape";
import { itemOf, type Item } from "./items";

/** Откуда строки: папка или корень домена; «Без папки»; отбор объектов. */
export type Source =
  | { type: "folder"; id: string; nested: boolean; domainId?: string }
  | { type: "nofolder"; domainId: string }
  | { type: "units"; params: ListUnitsParams };

const PAGE = 200;
interface Found {
  node: TreeNode;
  at: string | null;
}
interface Todo {
  /** Ветки, которые ещё не прочитаны */
  branches: { id: string; cursor?: string }[];
  domainId?: string | undefined;
}

type Nested = Awaited<ReturnType<typeof readNested>>;

/** Содержимое страницами; дальше — по «Показать ещё». */
export function useContents(source: Source) {
  const t = useT();
  const system = useSystem();
  const text = useText();
  const isFolder = (kind: string) => isOf(system, kind, "core.folder/1");
  const branch = source.type !== "folder" ? "" : source.id;
  const nested = source.type === "folder" && source.nested;
  const nofolder = source.type === "nofolder";
  const units = source.type === "units" ? source.params : null;
  const moves = useFolderPlan()?.moves ?? NO_MOVES;
  const direct = useInfiniteQuery({
    ...branchQuery(branchOf(source)),
    enabled: !nested && !units,
  });
  const deep = useInfiniteQuery({
    // Папка с содержимым переехала в плане — это другой список
    queryKey: ["units", "nested", branch, moves.map((m) => [m.folder.uid, m.to])],
    enabled: nested,
    staleTime: 0,
    initialPageParam: {
      branches: [{ id: branch }],
      domainId: source.type === "folder" ? source.domainId : undefined,
    },
    // Перенос той же папки таблицу не гасит: на экране прежние строки, пока консоль читает новые
    placeholderData: (was, query) => (query?.queryKey[2] === branch ? was : undefined),
    queryFn: ({ pageParam }): Promise<Nested> => readNested(system, pageParam, moves),
    getNextPageParam: (page: Nested) => page.next,
  });
  const listed = useInfiniteQuery({
    queryKey: ["units", "contents", units],
    enabled: !!units,
    staleTime: 0,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listUnits({ ...units, limit: PAGE, ...(pageParam !== null && { cursor: pageParam }) }),
    getNextPageParam: (page) => page.nextCursor ?? null,
  });
  const read = nested ? deep : units ? listed : direct;
  const found: Found[] | undefined = nested
    ? uniq(deep.data?.pages.flatMap((p) => p.found))
    : units
      ? listed.data?.pages.flatMap((p) => p.items.map((u) => ({ node: unitNode(u), at: u.folders?.[0] ?? null })))
      : direct.data?.pages.flatMap((p) => p.items.map((node) => ({ node, at: nofolder ? null : branch })));
  const moved = useMoved();
  const here = found && withDrafts(source, found, moved, nested ? NO_MOVES : moves);
  const shown = here?.filter(({ node }) => source.type === "units" || !isService(system, node.kind));
  const servers = [...new Set(shown?.map(({ node }) => node.unit?.brief?.["serverId"]))].filter(
    (id) => typeof id === "string",
  );
  const serverNames = useNames(servers.slice(0, system.limits.idsMax));
  const items = shown?.map(({ node, at }): Item => {
    const kind = system.kinds.get(node.kind);
    return itemOf({ ...node, implements: node.implements ?? kind?.implements ?? [] }, isFolder(node.kind), at, {
      kind: () => text(kind?.label) || node.kind,
      server: (uid) => (uid || isFolder(node.kind) ? (serverNames.get(uid) ?? "") : t("contents.noServer")),
    });
  });
  return {
    items,
    error: read.error,
    retry: () => void read.refetch(),
    more: read.hasNextPage ? () => void read.fetchNextPage() : null,
    busy: read.isFetchingNextPage,
  };
}

/** Ветка дерева с теми же строками: страница и дерево показывают одно и то же. */
function branchOf(source: Source): BranchRef {
  const layout = "folders";
  if (source.type !== "nofolder") return { layout, id: source.type === "folder" ? source.id : "" };
  const { domainId } = source;
  return { layout, id: groupId("nofolder", domainId), units: { domainId, noFolder: true } };
}
const NO_MOVES: readonly FolderMove[] = [];
/** Объекты и папки, которые черновик переложил: из этой папки или в неё. */
function withDrafts(source: Source, found: Found[], moved: readonly Draft[], moves: readonly FolderMove[]): Found[] {
  if (source.type === "units" || (!moved.length && !moves.length)) return found;
  const nofolder = source.type === "nofolder";
  // Со всеми вложенными: строки своих папок, новые — только у самой папки
  const places = nofolder
    ? [groupId("nofolder", source.domainId)]
    : [...new Set([source.id, ...found.flatMap((f) => f.at ?? [])])];
  const at = (place: string) => (nofolder ? null : place);
  const own = places.flatMap((place) =>
    withMoved(
      place,
      found.filter((f) => f.at === at(place)).map((f) => f.node),
      moved,
      moves,
    ).map((node) => ({ node, at: at(place) })),
  );
  const loose = nofolder ? [] : found.filter((f) => f.at === null);
  return uniq([...own, ...loose]) ?? [];
}
// Службы — в своей группе, а не в «Без папки»
const isService = ({ kinds }: System, kind: string) =>
  kinds.get(kind)?.["x-ui-category"]?.some((c) => (c.view as string | undefined) === "sys") === true;

/** Объект в двух папках — одна строка. */
const uniq = (found: Found[] | undefined) =>
  found && [...new Map(found.toReversed().map((f) => [f.node.id, f])).values()].toReversed();

/** Устройства папки со всеми вложенными: ветка за веткой, пока не наберётся страница. По folders и loose поток событий
 *  узнаёт, что страница устарела (core/units/liveTables.ts) */
async function readNested(system: System, { branches, domainId }: Todo, moves: readonly FolderMove[]) {
  const found: Found[] = [];
  const folders: string[] = [];
  const left = [...branches];
  for (let next = left.shift(); next; next = left.shift()) {
    const { id, cursor } = next;
    folders.push(id);
    const page = await getTreeChildren({ layout: "folders", parentId: id, limit: PAGE, ...(cursor && { cursor }) });
    if (page.nextCursor) left.unshift({ id, cursor: page.nextCursor });
    for (const node of page.items)
      if (!isOf(system, node.kind, "core.folder/1")) found.push({ node, at: id });
      else if (!moves.some((m) => m.folder.uid === node.id)) left.push({ id: node.id });
    // Переносимая папка — там, где она по плану
    if (!cursor) left.push(...moves.filter((m) => m.to === id).map((m) => ({ id: m.folder.uid })));
    if (found.length >= PAGE) break;
  }
  if (left.length) return { found, folders, next: { branches: left, domainId } };
  if (domainId === undefined) return { found, folders, next: null };
  // У домена — ещё объекты без папки
  const loose = await allUnits({ domainId, noFolder: true });
  found.push(...loose.map((u) => ({ node: unitNode(u), at: null })));
  return { found, folders, loose: domainId, next: null };
}
