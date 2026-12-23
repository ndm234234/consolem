import { useNow } from "../../../core/now";
import {
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { getUnitTimeline, listJournal, listUnitBookmarks } from "../../../core/api/gen/contract";
import type { JournalEvent, TimelinePage } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { toSpan, type Span } from "../../../core/video/spans";
import { around, covers, DAY, HOUR, scaled, type Range } from "./ticks";
import { dayStart } from "../../../form/frame/time";

export const WINDOWS = { hour: HOUR, hours6: 6 * HOUR, day: DAY, all: null };
export type Window = keyof typeof WINDOWS;

const PAGE = 500;
const PAUSE_MS = 350;
const EVENTS_MAX = 200;
const iso = (ms: number) => new Date(ms).toISOString();
export const eventMs = (e: JournalEvent) => Date.parse(e.occurredAt ?? e.at);

// Ключ не начинается с unit: событие объекта не должно перечитывать шкалу, она дорогая
const spansQuery = (uid: string, { from, to }: Range) =>
  infiniteQueryOptions({
    queryKey: ["timeline", uid, from, to],
    queryFn: ({ pageParam }) =>
      getUnitTimeline(uid, { from: iso(from), to: iso(to), limit: PAGE, ...(pageParam && { cursor: pageParam }) }),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor,
  });
const spansOf = (pages: TimelinePage[]): Span[] =>
  pages.flatMap((p) => p.items.map(toSpan)).sort((a, b) => a.from - b.from);

/** Шкала времени: что прочитано, масштаб, центр и переходы по ней. */
export function useTimeline(uid: string, player: Player) {
  const client = useQueryClient();
  const { can } = useSystem();
  const now = useNow(1000);
  const head = useStore(player.store, (s) => s.head);
  const [range, setRange] = useState<Range>(() => around(Date.now(), HOUR, Date.now()));
  const [zoom, setZoom] = useState(HOUR);
  const [window, setWindow] = useState<Window | null>("hour");
  const [day, setDay] = useState<number | null>(null);
  const [source, setSource] = useState("");
  // Куда тянут шкалу или что ещё не прочитано
  const [aim, setAim] = useState<number | null>(null);
  const goes = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const center = aim ?? head ?? now;
  /** Переход, который ещё ждёт шкалу, не нужен. */
  const cancel = () => {
    goes.current++;
    setAim(null);
  };
  // Ушли с камеры: переход не начинаем
  useEffect(
    () => () => {
      goes.current += 1;
    },
    [],
  );

  const enabled = can("getUnitTimeline");
  // Без воспроизведения шкала двигается сама, а на кадре остаётся живое
  const plays = can("getUnitPlayback");
  const seek = (at: number) => {
    if (plays) player.seek(at);
    else setAim(at < Date.now() ? at : null);
  };
  const read = useInfiniteQuery({ ...spansQuery(uid, range), enabled, placeholderData: keepPreviousData });
  const spans = useMemo(() => spansOf(read.data?.pages ?? []), [read.data]);
  // Есть ли ответ на этот отрезок; ошибка — тоже ответ
  const isRead = !read.isPending && !read.isPlaceholderData;
  const { dataUpdatedAt } = read;
  useEffect(() => {
    player.setSpans(spans, dataUpdatedAt);
  }, [player, spans, dataUpdatedAt]);

  const eventsQuery = (only: string) => ({
    queryKey: ["timelineEvents", uid, range.from, range.to, only],
    enabled: enabled && can("listJournal"),
    placeholderData: keepPreviousData,
    queryFn: () =>
      listJournal({
        deviceId: uid,
        from: iso(range.from),
        to: iso(range.to),
        limit: EVENTS_MAX,
        ...(only && { source: only }),
      }),
  });
  const events = useQuery(eventsQuery(source));
  const all = useQuery(eventsQuery(""));
  const marks = useQuery({
    queryKey: ["bookmarks", uid, range.from],
    enabled: can("listUnitBookmarks"),
    placeholderData: keepPreviousData,
    queryFn: () => listUnitBookmarks(uid, { from: iso(range.from), limit: EVENTS_MAX }),
  });

  // Прочитать и перейти; за это время попросили другое — не переходить
  const load = async (next: Range, then: (spans: Span[]) => void, onFail?: () => void) => {
    const go = ++goes.current;
    setRange(next);
    const data = await client.infiniteQuery(spansQuery(uid, next)).catch(() => null);
    if (go !== goes.current) return;
    setAim(null);
    if (!data) {
      // Отрезки прежней шкалы увели бы на чужую запись: где запись, решает сервер
      player.setSpans([], 0);
      onFail?.();
      return;
    }
    const found = spansOf(data.pages);
    player.setSpans(found, Date.now());
    then(found);
  };
  /** Смотреть с момента. */
  const go = (at: number) => {
    const t = Date.now();
    const play = () => seek(at);
    // «Всё» прочитано от первой записи: раньше неё идти некуда
    const isInside = (window === "all" && at >= range.from) || covers(range, at, zoom, t);
    if (!enabled || at >= t || (isInside && isRead)) {
      cancel();
      play();
      return;
    }
    setAim(at);
    // Отрезок ещё читают — ждём и его: без шкалы пропуск не отличить от записи
    void load(isInside ? range : around(at, zoom, t), play, play);
  };
  const show = (nextZoom: number) => {
    setZoom(nextZoom);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const t = Date.now();
      if (enabled && !covers(range, center, nextZoom, t)) setRange(around(center, nextZoom, t));
    }, PAUSE_MS);
  };
  return {
    uid,
    range,
    spans,
    zoom,
    window,
    day,
    center,
    plays,
    /** Откуда перематывать */
    get moment() {
      return plays ? (aim ?? player.moment) : center;
    },
    /** Шкала не на «сейчас», а на кадре живое */
    away: !plays && aim !== null,
    now,
    source,
    read,
    unavailable: read.data?.pages.at(-1)?.unavailable ?? [],
    events,
    sources: [...new Set(all.data?.items.flatMap((e) => e.source ?? []) ?? [])],
    marks,
    go,
    setSource,
    /** Шкалу тянут; null — отпустили без перехода */
    drag: (at: number | null) => {
      setAim(at);
      if (at !== null) player.scrub(at);
    },
    aim,
    cancel,
    /** К живому. */
    goLive: () => {
      cancel();
      const t = Date.now();
      // Шкала ушла далеко: у «сейчас» запись ещё не прочитана
      if (enabled && !covers(range, t, zoom, t)) setRange(around(t, zoom, t));
      player.goLive();
    },
    scale: (larger: boolean) => {
      setWindow(null);
      show(scaled(zoom, larger));
    },
    setWindow: (w: Window) => {
      setWindow(w);
      setDay(null);
      const size = WINDOWS[w];
      if (size !== null) {
        show(size);
        return;
      }
      // Всё, что записано: без границ
      const to = Date.now();
      void getUnitTimeline(uid, { limit: PAGE })
        .then((page) => {
          const from = page.items.length ? Math.min(...page.items.map((s) => Date.parse(s.start))) : to - DAY;
          client.setQueryData(spansQuery(uid, { from, to }).queryKey, { pages: [page], pageParams: [""] });
          setRange({ from, to });
          setZoom((to - from) * 2);
        })
        .catch(() => undefined);
    },
    /** Сутки: запись с первого отрезка, масштаб прежний. */
    goDay: (at: number, onEmpty: () => void) => {
      const from = dayStart(at);
      const to = Math.min(dayStart(at, 1), Date.now());
      // Масштаб остаётся прежним, как в старой: шкала встанет у первой записи суток
      setDay(from);
      void load({ from, to }, (found) => {
        const first = found.find((s) => !s.fenced) ?? found[0];
        if (first) seek(Math.max(first.from, from));
        else onEmpty();
      });
    },
  };
}
export type Timeline = ReturnType<typeof useTimeline>;
