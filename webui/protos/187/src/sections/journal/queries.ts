import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo } from "react";
import { listJournal, listJournalFacets, listJournalKinds, listUnits } from "../../core/api/gen/contract";
import type { JournalEvent, ListJournalParams, SourceUnavailable, Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useLive, useWatch } from "../../core/units/Live";
import { isPending, params, parseInput, period, searchWords } from "./conditions";
import { journal, useJournal } from "./state";

const MAX_STEPS = 20;
const LIVE_PAUSE = 1000;
const NEWEST_EVERY = 10_000;

/** Текст поиска, который уже отбирает события; ввод, который ждёт подсказку, — ещё нет. */
export function useTyped(): string {
  const t = useT();
  const text = useJournal((s) => s.text);
  return isPending(parseInput(text, searchWords(t))) ? "" : text.trim();
}
/** Условия на экране → параметры запроса. */
export function useParams(): ListJournalParams {
  const typed = useTyped();
  const { feature } = useSystem();
  const search = feature("journalSearch");
  const once = feature("journalAuditObjects");
  const byServer = feature("journalByServer");
  const { conditions, now, category } = useJournal((s) => s);
  return useMemo(() => {
    return {
      ...(search
        ? params(byServer ? conditions : { ...conditions, place: null }, typed, now)
        : { ...period(conditions, now), ...(category && { category }) }),
      // Одно действие — одна строка: запись о запросе не повторяет записи по объектам
      ...(once && { hideDetailedRequests: true }),
    };
  }, [search, once, byServer, conditions, typed, now, category]);
}

export interface EventPage {
  items: JournalEvent[];
  next: string | null;
  prev: string | null;
  offset: number;
  withheld: number;
  /** Чья история не прочитана: сервер без связи */
  unavailable: SourceUnavailable[];
}

export function usePage() {
  const p = useParams();
  const { cursor, trail, size, reveal, stopped } = useJournal((s) => s);
  return useQuery({
    queryKey: ["journal", "list", p, cursor, size, reveal],
    enabled: !stopped,
    // Части экрана, которые встают после списка, не читают его снова
    staleTime: LIVE_PAUSE,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => readPage(p, cursor, size, reveal, trail.length * size, signal),
  });
}
/** Остановить чтение: запросы к серверу обрываются. Читалась другая страница — на экране остаётся прежняя. */
export function useStopReading() {
  const client = useQueryClient();
  const cancel = (what: string) => void client.cancelQueries({ queryKey: ["journal", what] });
  return () => {
    const { from } = journal.getState();
    journal.setState(from ? { ...from, from: null } : { stopped: true });
    cancel("list");
    if (from) return;
    cancel("facets");
    cancel("newest");
  };
}

async function readPage(
  p: ListJournalParams,
  cursor: string | null,
  limit: number,
  reveal: string | null,
  offset: number,
  signal: AbortSignal,
): Promise<EventPage> {
  const read = (at: string | null) => listJournal({ ...p, limit, ...(at !== null && { cursor: at }) }, { signal });
  let start = offset;
  let page = await read(cursor).catch((e: unknown) => {
    // Курсор просрочен: читаем сначала
    if (!(cursor !== null && e instanceof ApiError && e.problem?.code === "INVALID_CURSOR")) throw e;
    start = 0;
    return read(null);
  });
  const first = { page, start };
  const found = () => !reveal || page.items.some((e) => e.id === reveal);
  for (let i = 0; i < MAX_STEPS && page.nextCursor && !found(); i++) {
    start += page.items.length;
    page = await read(page.nextCursor);
  }
  // Записи из ссылки в списке нет (запись о запросе скрыта): подробности открыты, а список — с начала
  if (!found()) ({ page, start } = first);
  return {
    items: page.items,
    next: page.nextCursor ?? null,
    prev: page.prevCursor ?? null,
    offset: page.offset ?? start,
    withheld: page.withheldCount ?? 0,
    unavailable: page.unavailable ?? [],
  };
}

export interface Facets {
  total: number;
  periodTotal: number;
  counts: Readonly<Record<"level" | "kind" | "deviceId" | "actor", ReadonlyMap<string, number>>>;
}
/** Сколько событий у каждого значения. null — система не считает или ответа ещё нет. */
export const useFacets = (): Facets | null => useCounts().data ?? null;
/** Сколько событий в отборе на экране. null — неизвестно: счётчиков нет или они от прежнего отбора. */
export function useTotal(): number | null {
  const { data, isPlaceholderData } = useCounts();
  return isPlaceholderData ? null : (data?.total ?? null);
}
/** Сколько служебных событий список не показывает. */
export function useHiddenService(): number {
  const { levels, service } = useJournal((s) => s.conditions);
  const hidden = useFacets()?.counts.level.get("service") ?? 0;
  return levels.length || service ? 0 : hidden;
}
/** Первый ответ со счётчиками ещё идёт. */
export function useCounting(): boolean {
  const { data, isFetching } = useCounts();
  return isFetching && !data;
}
function useCounts() {
  const p = useParams();
  const { can, feature } = useSystem();
  const stopped = useJournal((s) => s.stopped);
  return useQuery({
    queryKey: ["journal", "facets", p],
    enabled: feature("journalSearch") && can("listJournalFacets") && !stopped,
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<Facets> => {
      const { total, periodTotal, facets } = await listJournalFacets(p, { signal });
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

/** Список и счётчики — заново. */
export function useReread() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["journal", "list"] });
    void client.invalidateQueries({ queryKey: ["journal", "facets"] });
  };
}
/**
 * Записи, о которых поток молчит: он шлёт только события объектов на экране. Первая страница раз в 10 с спрашивает номер
 * самой новой записи отбора и читает список заново, только если номер другой. page — прочитанный список этого отбора;
 * undefined — его ещё читают, сравнивать не с чем.
 */
export function useNewEvents(page: EventPage | undefined) {
  const p = useParams();
  const { cursor, reveal, stopped, conditions } = useJournal((s) => s);
  const reread = useReread();
  const first = page && (page.items[0]?.id ?? null);
  const ended = () => conditions.span !== null && conditions.span.to < Date.now();
  const { data: newest } = useQuery({
    queryKey: ["journal", "newest", p],
    enabled: first !== undefined && cursor === null && reveal === null && !stopped,
    initialData: first,
    staleTime: NEWEST_EVERY,
    refetchInterval: () => (ended() ? false : NEWEST_EVERY),
    queryFn: async ({ signal }) => (await listJournal({ ...p, limit: 1 }, { signal })).items[0]?.id ?? null,
  });
  const compare = useEffectEvent((id: string | null | undefined) => {
    if (id && id !== first) reread();
  });
  useEffect(() => {
    compare(newest);
  }, [newest]);
}
/** Новые записи об объектах на экране — сразу. */
export function useLiveJournal(uids: string[]) {
  const reread = useEffectEvent(useReread());
  const { listen } = useLive();
  const key = uids.join(",");
  useWatch(useMemo(() => (key ? key.split(",") : []), [key]));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = listen((m) => {
      if (m.type !== "journal.event") return;
      timer ??= setTimeout(() => {
        timer = undefined;
        reread();
      }, LIVE_PAUSE);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [listen]);
}
