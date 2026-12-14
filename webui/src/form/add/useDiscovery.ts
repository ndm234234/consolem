import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef } from "react";
import { getDiscovery, startDiscovery, stopDiscovery } from "../../core/api/gen/contract";
import type { Discovery, DiscoveryCandidateCategory, DiscoveryStart } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useStreamMessages } from "../../core/units/Live";
import { toast } from "../../ui/toasts";
import { useAddKept } from "./store";

const key = (domainId: string) => ["add", "discovery", domainId] as const;
const POLL_MS = 2000;

/** Поиск в сети домена со всеми найденными. */
const discoveryQuery = (domainId: string) =>
  queryOptions({
    queryKey: key(domainId),
    staleTime: 0,
    queryFn: async (): Promise<Discovery> => {
      const first = await getDiscovery(domainId);
      const candidates = [...first.candidates];
      let cursor = first.nextCursor;
      while (cursor !== undefined) {
        const page = await getDiscovery(domainId, { cursor });
        candidates.push(...page.candidates);
        cursor = page.nextCursor;
      }
      return { ...first, candidates };
    },
  });

/** Тело запуска: категория ip — умолчание контракта, её не шлём, как старая. */
function bodyOf({ category, ...rest }: DiscoveryStart): DiscoveryStart {
  return category && category !== "ip" ? { ...rest, category } : rest;
}

/** Где идёт поиск, который запустил не этот экран. */
export interface ForeignSearch {
  serverId: string;
  category: DiscoveryCandidateCategory;
}

/**
 * Найденное в сети и ход поиска. where — где искать: новое место — новый поиск.
 * Чужой поиск (другой администратор или вкладка, 409 BUSY на запуск) консоль не останавливает,
 * а подхватывает и сообщает его место в onForeign, как старая (js/found-filter.js, refreshDeviceSearch).
 * Останавливает она только по слову человека: «Остановить» или новое место поиска.
 */
export function useDiscovery(domainId: string, where: DiscoveryStart, onForeign?: (at: ForeignSearch) => void) {
  const client = useQueryClient();
  const read = useQuery({
    ...discoveryQuery(domainId),
    // Поток сообщает о находках; опрос — на случай, если события потерялись
    refetchInterval: ({ state }) => (state.data?.state === "searching" ? POLL_MS : false),
  });
  const again = () => client.invalidateQueries({ queryKey: key(domainId) });
  useStreamMessages((m) => {
    if (m.type.startsWith("discovery.")) void again();
  });
  // «Остановить» до ответа на запуск ждёт его: раньше останавливать нечего
  const scope = { id: `discovery ${domainId}` };
  const start = useMutation({
    scope,
    /** replace — человек сменил место: идущий поиск остановить. Иначе — подхватить его. */
    mutationFn: async (replace: boolean): Promise<ForeignSearch | undefined> => {
      try {
        await startDiscovery(domainId, bodyOf(where));
        return undefined;
      } catch (e) {
        if (!(e instanceof ApiError) || e.problem?.code !== "BUSY") throw e;
        const now = await getDiscovery(domainId);
        const at: ForeignSearch = { serverId: now.serverId ?? "", category: now.category ?? "ip" };
        if (at.serverId === (where.serverId ?? "") && at.category === (where.category ?? "ip")) return undefined;
        if (!replace) return at;
        await stopDiscovery(domainId);
        await startDiscovery(domainId, bodyOf(where));
        return undefined;
      }
    },
    onSettled: again,
  });
  const problem = useProblemText();
  // Отказ остановки — словами: 409 BUSY reason otherClient — поиск продлевает другой клиент, он закончится сам (запрос ngp 115658Z)
  const stop = useMutation({
    scope,
    mutationFn: () => stopDiscovery(domainId),
    onError: (e) => toast(problem(e)),
    onSettled: again,
  });
  const { serverId, category } = where;
  // Вернулись на вкладку мастера: найденное на месте, снова не ищем
  const [sought, setSought] = useAddKept("net.sought", "");
  const run = (replace: boolean) => {
    start.mutate(replace, { onSuccess: (at) => at && onForeign?.(at) });
  };
  // Первый запуск — окно открыли: идущий поиск подхватить. Дальше место меняет человек
  const opened = useRef(false);
  const begin = useEffectEvent(() => {
    const replace = opened.current;
    opened.current = true;
    const place = [domainId, serverId, category].join();
    if (category && place === sought && read.data) return;
    setSought(place);
    run(replace);
  });
  useEffect(() => {
    begin();
  }, [domainId, serverId, category]);
  return {
    data: start.isPending ? undefined : read.data,
    busy: start.isPending || read.data?.state === "searching",
    error: start.error ?? read.error,
    dataUpdatedAt: read.dataUpdatedAt,
    start: () => {
      run(false);
    },
    stop: () => stop.mutate(),
  };
}
