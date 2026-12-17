import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { listCatalogUsers } from "../../core/api/gen/contract";
import type { CatalogReadError, CatalogUser, ListCatalogUsersParams } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { catalogOf, type AccessState } from "./model";

/** Сколько людей каталога читает одна страница */
const PAGE = 100;
/** Пауза в наборе, после которой ищет каталог, мс */
const TYPING = 300;

function usePaused(value: string): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setPaused(value), TYPING);
    return () => clearTimeout(timer);
  }, [value]);
  return paused;
}

/** Система умеет читать людей каталога и связывать с ними пользователей. */
export function useCatalogPeople() {
  const { can, feature } = useSystem();
  return feature("accessCatalogUsers") && can("listCatalogUsers");
}
/** Каталоги, которые есть на сервере: у каталога из черновика людей ещё не прочитать. */
export function useSavedCatalogs() {
  const { server, state } = useAccess();
  return state.catalogs.filter((c) => catalogOf(server, c.id));
}

type Where = Pick<ListCatalogUsersParams, "inSystem" | "roleId">;
/** Люди каталога страницами; ищет и отбирает сервер. */
export function useCatalogUsers(catalogId: string, q: string, where: Where = {}) {
  const client = useQueryClient();
  const words = usePaused(q.trim());
  const queryKey = [...ACCESS, "catalogUsers", catalogId, words, where];
  const read = useInfiniteQuery({
    queryKey,
    enabled: !!catalogId,
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      listCatalogUsers(
        catalogId,
        { ...where, limit: PAGE, ...(words && { q: words }), ...(pageParam && { cursor: pageParam }) },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor,
  });
  const pages = read.data?.pages ?? [];
  const errors = new Map(pages.flatMap((p) => p.errors ?? []).map((e) => [`${e.source}:${e.reason}`, e]));
  return {
    items: pages.flatMap((p) => p.items),
    errors: [...errors.values()],
    total: pages[0]?.total,
    ready: !!read.data,
    busy: read.isFetching || words !== q.trim(),
    error: read.isFetching ? null : read.error,
    more: read.hasNextPage ? () => void read.fetchNextPage() : null,
    retry: () => {
      // Курсор протух — читаем с начала
      if (read.error instanceof ApiError && read.error.problem?.code === "INVALID_CURSOR")
        void client.resetQueries({ queryKey, exact: true });
      else if (read.isFetchNextPageError) void read.fetchNextPage();
      else void read.refetch();
    },
  };
}

interface Whole {
  items: CatalogUser[];
  errors: CatalogReadError[];
  /** Права, какими они были, когда каталог начали читать */
  seen: AccessState;
}
/** Каталог целиком: по нему судят, кого в каталоге больше нет. Права обновились — не перечитываем. */
export function useWholeCatalog(catalogId: string, state: AccessState) {
  const { limits } = useSystem();
  return useQuery({
    queryKey: ["catalogWhole", catalogId],
    enabled: !!catalogId,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }): Promise<Whole> => {
      const out: Whole = { items: [], errors: [], seen: state };
      let cursor: string | undefined;
      do {
        const page = await listCatalogUsers(
          catalogId,
          { limit: Math.min(limits.pageMax, 1000), ...(cursor && { cursor }) },
          { signal },
        );
        out.items.push(...page.items);
        out.errors.push(...(page.errors ?? []));
        cursor = page.nextCursor;
      } while (cursor && !out.errors.length);
      return out;
    },
  });
}
