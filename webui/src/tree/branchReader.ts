import { InfiniteQueryObserver, type QueryClient } from "@tanstack/react-query";
import type { TreeNode } from "../core/api/gen/contract.schemas";
import { ApiError } from "../core/api/problem";
import { branchKey, branchQuery, type BranchRef } from "../core/units/queries";

export interface Branch {
  nodes: TreeNode[];
  state: "loading" | "ready" | "failed";
  /** Есть непрочитанные страницы */
  more: boolean;
  /** Читается следующая страница или, после отказа, ветка снова */
  busy: boolean;
  /** Следующая страница не прочиталась */
  stuck: boolean;
  /** Сколько детей всего, если сервер сказал */
  count: number | undefined;
}
export type Branches = ReadonlyMap<string, Branch>;
export const refKey = ({ layout, id }: Pick<BranchRef, "layout" | "id">) => `${layout}|${id ?? ""}`;

/** Читает открытые ветки дерева и следит за ними. Данные живут в кэше запросов. */
export function createBranchReader(client: QueryClient) {
  const reading = new Map<string, { ref: BranchRef; next: () => void; stop: () => void }>();
  const listeners = new Set<() => void>();
  let branches: Branches = new Map();

  function set(key: string, branch: Branch | null) {
    const next = new Map(branches);
    if (branch) next.set(key, branch);
    else next.delete(key);
    branches = next;
    for (const l of listeners) l();
  }

  function start(key: string, ref: BranchRef) {
    const observer = new InfiniteQueryObserver(client, branchQuery(ref));
    const publish = () => {
      const { data, errorUpdateCount, isFetching, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
        observer.getCurrentResult();
      // Ветку читают снова после отказа: запрос опять «ждёт», а для дерева это тот же отказ — строки под ней стоят
      const failed = !data && errorUpdateCount > 0;
      set(key, {
        nodes: data ? data.pages.flatMap((p) => p.items) : [],
        state: data ? "ready" : failed ? "failed" : "loading",
        more: hasNextPage,
        busy: isFetchingNextPage || (failed && isFetching),
        stuck: isFetchNextPageError,
        count: data?.pages[0]?.parentCount,
      });
    };
    const stop = observer.subscribe(publish);
    const next = () => {
      const { error, data, isFetching } = observer.getCurrentResult();
      if (isFetching) return;
      // Курсор протух — ветка читается с начала
      if (error instanceof ApiError && error.problem?.code === "INVALID_CURSOR")
        void client.resetQueries({ queryKey: branchKey(ref.layout, ref.id), exact: true });
      else if (data) void observer.fetchNextPage();
      else void observer.refetch();
    };
    reading.set(key, { ref, next, stop });
    publish();
  }

  function want(refs: BranchRef[]) {
    const wanted = new Map(refs.map((ref) => [refKey(ref), ref]));
    for (const [key, { stop }] of reading)
      if (!wanted.has(key)) {
        stop();
        reading.delete(key);
        set(key, null);
      }
    for (const [key, ref] of wanted) if (!reading.has(key)) start(key, ref);
  }

  return {
    want,
    /** Следующая страница ветки; непрочитанная ветка читается снова */
    more: (ref: BranchRef) => {
      reading.get(refKey(ref))?.next();
    },
    get: () => branches,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
