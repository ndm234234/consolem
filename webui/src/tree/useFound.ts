import {
  useInfiniteQuery,
  useIsFetching,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getTreePaths, listUnits } from "../core/api/gen/contract";
import type { GetTreeChildren200, TreeNode, TreePathStep, Unit } from "../core/api/gen/contract.schemas";
import { useDomainChoice } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { layoutOf } from "../core/kinds/system";
import { unitNode } from "../core/units/queries";
import { searchKinds, statusKinds, useTreeFilter, type Picked } from "./filter";
import { laidIn } from "./laid";
import { hasStatus } from "./nodeStatus";
import { useFolderPlan } from "./folderMoves";
import { flatRows, foundRows } from "./found";
import { groupId } from "./shape";
import { ownGroupOf } from "./useReveal";
import type { useTreeView } from "./useTree";

/** Столько найденного консоль читает сама, дальше — по «Искать дальше» */
const PAGE = 200;
interface Page {
  nodes: TreeNode[];
  chains: [string, TreePathStep[][]][];
  next: string | null;
}

/** Страница отбора; у готового списка cursor — номер первого объекта. */
async function readPicked({ ids, filter }: Picked, cursor: string | null, signal: AbortSignal) {
  if (!ids) return listUnits({ ...filter, limit: PAGE, ...(cursor !== null && { cursor }) }, { signal });
  const from = Number(cursor ?? 0);
  const part = ids.slice(from, from + PAGE);
  const { items } = part.length ? await listUnits({ ids: part.join(","), limit: PAGE }, { signal }) : { items: [] };
  return { items, ...(from + PAGE < ids.length && { nextCursor: String(from + PAGE) }) };
}

/** Строки дерева, которые консоль уже прочитала, в порядке дерева. */
function treeOrder(client: QueryClient, layout: string): Map<string, TreeNode> {
  const branches = client.getQueriesData<InfiniteData<GetTreeChildren200>>({ queryKey: ["tree", layout] });
  return new Map(branches.flatMap(([, b]) => b?.pages.flatMap((p) => p.items) ?? []).map((n) => [n.id, n]));
}

/** Места, под которыми дерево показывает найденное: их строки уже видны. */
export function useFoundPlaces(slice: string): string[] {
  const client = useQueryClient();
  const q = useTreeFilter((s) => s.q);
  const plan = useFolderPlan();
  // Поиск закончился — места прочитаны
  useIsFetching({ queryKey: ["units", "found"] });
  return client
    .getQueriesData<InfiniteData<Page>>({ queryKey: ["units", "found", slice] })
    .filter(([key]) => (key.at(-1) as { q: string }).q === q)
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap((p) => p.chains.flatMap(([, chains]) => chains.flatMap((c) => plan?.rechain(c) ?? c).map((s) => s.id)));
}

/** Найденное в срезе. null — дерево не сужено. */
export function useFound({ slice, group }: ReturnType<typeof useTreeView>) {
  const t = useT();
  const system = useSystem();
  const { kinds, can, limits } = system;
  const client = useQueryClient();
  const domainId = useDomainChoice();
  const filter = useTreeFilter((s) => s);
  const { q, exactNumber, status, picked } = filter;
  const detectorKinds = new Set([...kinds.keys()].filter((k) => kinds.get(k)?.implements?.includes("vms.detector/1")));
  const isAcs = (s: TreePathStep) => kinds.get(s.kind)?.implements?.includes("vms.acs/1") === true;
  // Отбор по состоянию: встроенный детектор — строка под камерой, в число найденного не входит
  const ownDetectors = status !== null && (slice === "all" || slice === "cam");
  const on = q !== "" || status !== null || picked !== null;
  const layout = layoutOf(slice, group);
  const key = JSON.stringify([slice, group, domainId, filter]);
  const found = useInfiniteQuery({
    queryKey: ["units", "found", slice, layout, domainId, filter],
    enabled: on,
    staleTime: 0,
    initialPageParam: null as string | null,
    getNextPageParam: (page: Page) => page.next,
    // Пока ищется новый текст, на месте прежнее найденное
    placeholderData: (before) => before,
    queryFn: async ({ pageParam, signal }): Promise<Page> => {
      const own = (status ? statusKinds(kinds, slice) : searchKinds(kinds, slice)).filter(laidIn(system, slice));
      const kind = [...new Set(status && slice === "cam" ? [...own, ...detectorKinds] : own)].join(",");
      if (!kind && !picked) return { nodes: [], chains: [], next: null };
      const asNode = (u: Unit): TreeNode => {
        const profiles = kinds.get(u.kind)?.implements;
        return { ...unitNode(u), ...(profiles && { implements: profiles }) };
      };
      const read = async (cursor: string | null) => {
        if (picked) return readPicked(picked, cursor, signal);
        const { items, ...rest } = await listUnits(
          {
            kind,
            limit: PAGE,
            ...(q && { q }),
            ...(exactNumber && { fields: "short" }),
            ...(status && { status: status.split(":")[0] ?? status }),
            ...(domainId !== null && { domainId }),
            ...(cursor !== null && { cursor }),
          },
          { signal },
        );
        const fits = (u: Unit) =>
          (!ownDetectors || u.properties["builtin"] === true || !detectorKinds.has(u.kind)) &&
          hasStatus(asNode(u), status ?? "");
        return { ...rest, items: status ? items.filter(fits) : items };
      };
      let page = await read(pageParam);
      while (!page.items.length && page.nextCursor) page = await read(page.nextCursor);
      const ids = page.items.map((u) => u.uid).join(",");
      const paths = ids && can("getTreePaths") ? (await getTreePaths({ layout, ids }, { signal })).items : [];
      // Что стоит под СКУД, в «Оборудовании» и «Камерах» не показывают
      const acs = new Set(
        ownDetectors ? paths.filter((p) => p.chains.some((c) => c.some(isAcs))).map((p) => p.id) : [],
      );
      return {
        nodes: page.items.filter((u) => !acs.has(u.uid)).map(asNode),
        chains: paths.map(({ id, chains }): [string, TreePathStep[][]] => [id, chains]),
        next: page.nextCursor ?? null,
      };
    },
  });
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const fold = useCallback((key: string, open: boolean) => {
    setClosed((was) => {
      const next = new Set(was);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const pages = found.data?.pages;
  const plan = useFolderPlan();
  const { hits, rows } = useMemo(() => {
    const nodes = pages?.flatMap((p) => p.nodes) ?? [];
    const isPlace = (s: TreePathStep) =>
      ["vms.server/1", "vms.archive/1"].some((p) => system.kinds.get(s.kind)?.implements?.includes(p));
    // Объект без папки и служба — в своей группе под доменом; сервера службы по папкам не видно
    const inGroup = (chain: TreePathStep[]): TreePathStep[] => {
      const [domain, ...own] = chain;
      if (!domain || !own[0]) return chain;
      const rest = isPlace(own[0]) ? own.slice(1) : own;
      const [top] = rest;
      const group = top && !isPlace(top) && ownGroupOf(system, top, layout);
      if (group !== "nofolder" && group !== "svcs") return chain;
      return [domain, { id: groupId(group, domain.id), kind: group, name: t(`tree.group.${group}`) }, ...rest];
    };
    const grouped = slice === "all" || slice === "cam" || slice === "acfa";
    // Папка ждёт переноса в плане: найденное стоит там же, где в дереве
    const served = pages?.flatMap((p) => p.chains) ?? [];
    const paths = plan ? served.map(([id, c]): [string, TreePathStep[][]] => [id, c.map(plan.rechain)]) : served;
    const chains = new Map(grouped ? paths.map(([id, c]) => [id, c.map(inGroup)]) : paths);
    const counted = nodes.filter((n) => !ownDetectors || !n.implements?.includes("vms.detector/1"));
    const hits = new Set(counted.map((n) => n.id));
    // Найдено не всё или много — списком, иначе деревом
    const flat = pages?.at(-1)?.next != null || hits.size > limits.idsMax;
    return {
      hits,
      rows: flat ? flatRows(counted, new Map(paths)) : foundRows(nodes, chains, closed, treeOrder(client, layout)),
    };
  }, [pages, plan, closed, client, layout, system, slice, ownDetectors, limits, t]);

  const [asked, setAsked] = useState({ key: "", want: 0 });
  const want = asked.key === key ? asked.want : PAGE;
  const { hasNextPage, isFetching, isError, isPlaceholderData, fetchNextPage } = found;
  const reads = on && hasNextPage && !isFetching && !isError && !isPlaceholderData && hits.size < want;
  useEffect(() => {
    if (reads) void fetchNextPage();
  }, [reads, fetchNextPage]);
  const more = () => {
    setAsked({ key, want: hits.size + PAGE });
    void fetchNextPage();
  };
  return on ? { rows, hits, fold, found, more } : null;
}
