import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { listJournal, listJournalFacets, listJournalKinds, listUnits } from "../../core/api/gen/contract";
import type { JournalEvent, ListJournalParams, SourceUnavailable, Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useLive, useWatch } from "../../core/units/Live";
import { isPending, params, parseInput, RANGES, searchWords } from "./conditions";
import { useJournal } from "./state";

const MAX_STEPS = 20;
const LIVE_PAUSE = 1000;

/** Условия на экране → параметры запроса. */
export function useParams(): ListJournalParams {
  const t = useT();
  const { feature } = useSystem();
  const search = feature("journalSearch");
  const once = feature("journalAuditObjects");
  const { conditions, text, now, category } = useJournal((s) => s);
  return useMemo(() => {
    if (!search) return { from: new Date(now - RANGES[conditions.range]).toISOString(), ...(category && { category }) };
    return {
      ...params(conditions, isPending(parseInput(text, searchWords(t))) ? "" : text, now),
      // Одно действие — одна строка: запись о запросе не повторяет записи по объектам
      ...(once && { hideDetailedRequests: true }),
    };
  }, [search, once, conditions, text, now, category, t]);
}

export interface EventPage {
  items: JournalEvent[];
  next: string | null;
  prev: string | null;
  offset: number;
  withheld: number;
  /** Чья история не прочитана: сервер без связи */
  unavailable: SourceUnavailable[];
  /** Сколько шёл запрос */
  ms: number;
}

export function usePage() {
  const p = useParams();
  const { cursor, trail, size, reveal } = useJournal((s) => s);
  return useQuery({
    queryKey: ["journal", "list", p, cursor, size, reveal],
    // Части экрана, которые встают после списка, не читают его снова
    staleTime: LIVE_PAUSE,
    placeholderData: keepPreviousData,
    queryFn: () => readPage(p, cursor, size, reveal, trail.length * size),
  });
}

async function readPage(
  p: ListJournalParams,
  cursor: string | null,
  limit: number,
  reveal: string | null,
  offset: number,
): Promise<EventPage> {
  const started = performance.now();
  const read = (at: string | null) => listJournal({ ...p, limit, ...(at !== null && { cursor: at }) });
  let start = offset;
  let page = await read(cursor).catch((e: unknown) => {
    // Курсор просрочен: читаем сначала
    if (!(cursor !== null && e instanceof ApiError && e.problem?.code === "INVALID_CURSOR")) throw e;
    start = 0;
    return read(null);
  });
  for (let i = 0; i < MAX_STEPS && reveal && page.nextCursor && !page.items.some((e) => e.id === reveal); i++) {
    start += page.items.length;
    page = await read(page.nextCursor);
  }
  return {
    items: page.items,
    next: page.nextCursor ?? null,
    prev: page.prevCursor ?? null,
    offset: page.offset ?? start,
    withheld: page.withheldCount ?? 0,
    unavailable: page.unavailable ?? [],
    ms: Math.round(performance.now() - started),
  };
}

export interface Facets {
  total: number;
  periodTotal: number;
  counts: Readonly<Record<"level" | "kind" | "deviceId" | "actor", ReadonlyMap<string, number>>>;
}
/** Сколько событий у каждого значения. null — система не считает. */
export function useFacets(): Facets | null {
  const p = useParams();
  const { can, feature } = useSystem();
  const { data } = useQuery({
    queryKey: ["journal", "facets", p],
    enabled: feature("journalSearch") && can("listJournalFacets"),
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Facets> => {
      const { total, periodTotal, facets } = await listJournalFacets(p);
      const map = (list: { value: string; count: number }[]) => new Map(list.map((x) => [x.value, x.count]));
      return {
        total,
        periodTotal,
        counts: {
          level: map(facets.level),
          kind: map(facets.kind),
          deviceId: map(facets.deviceId),
          actor: map(facets.actor),
        },
      };
    },
  });
  return data ?? null;
}

export function useKinds() {
  const { can } = useSystem();
  return useQuery({
    queryKey: ["journal", "kinds"],
    enabled: can("listJournalKinds"),
    queryFn: async () => new Map((await listJournalKinds()).items.map((k) => [k.id, k])),
  }).data;
}

/** Открытое событие: из списка, а если страница другая — с сервера. */
export function useEvent(id: string | null, items: readonly JournalEvent[]): JournalEvent | null {
  const { feature } = useSystem();
  const listed = items.find((e) => e.id === id);
  const { data } = useQuery({
    queryKey: ["journal", "event", id],
    enabled: id !== null && !listed && feature("journalSearch"),
    queryFn: () => readEvent(id ?? ""),
  });
  return listed ?? (id === null ? null : (data ?? null));
}
export const readEvent = async (id: string) =>
  (await listJournal({ around: id, limit: 1 })).items.find((e) => e.id === id) ?? null;

/** Объекты событий. Нет в ответе — удалён или не виден. */
export function useObjects(uids: readonly string[]) {
  const { idsMax } = useSystem().limits;
  const ids = [...new Set(uids)].sort();
  const { data, isPlaceholderData } = useQuery({
    queryKey: ["units", "journal", ids],
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const found: Unit[] = [];
      for (let i = 0; i < ids.length; i += idsMax) {
        const part = ids.slice(i, i + idsMax);
        found.push(...(await listUnits({ ids: part.join(","), limit: part.length })).items);
      }
      return found;
    },
  });
  const byUid = useMemo(() => new Map(data?.map((u) => [u.uid, u])), [data]);
  return { get: (uid: string) => byUid.get(uid), loading: !data || isPlaceholderData };
}

/** Новые записи об объектах на экране; о чём поток молчит, появится при следующем запросе. */
export function useLiveJournal(uids: string[]) {
  const client = useQueryClient();
  const { listen } = useLive();
  const key = uids.join(",");
  useWatch(useMemo(() => (key ? key.split(",") : []), [key]));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = listen((m) => {
      if (m.type !== "journal.event") return;
      timer ??= setTimeout(() => {
        timer = undefined;
        void client.invalidateQueries({ queryKey: ["journal", "list"] });
        void client.invalidateQueries({ queryKey: ["journal", "facets"] });
      }, LIVE_PAUSE);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [client, listen]);
}
