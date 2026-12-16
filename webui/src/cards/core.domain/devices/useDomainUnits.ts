import { infiniteQueryOptions, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { listUnits } from "../../../core/api/gen/contract";
import type { DiscoveryCandidate, ListUnits200, ListUnitsParams, Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds } from "../../../core/units/lists";
import { serverQueries, type ServerQuery } from "./serverQueries";

/** Сколько устройств каждого отбора читает одна страница, как в старой. */
const PAGE = 250;
/** Пауза в наборе, после которой ищет сервер, мс */
const TYPING = 300;
/** Сколько адресов находок проверяем сразу */
const AT_ONCE = 4;
// Оборудование, кроме камер, по видам и профилям
const KINDS = ["ipsrv", "eventsrc", "acfa", "input.keyboard"];

/** Где продолжить: оставшиеся запросы (undefined — без слов) и курсор первого из них */
interface Place {
  left: (string | undefined)[];
  cursor: string | undefined;
}
interface Page {
  items: Unit[];
  /** Устройства, в которых стоят объекты страницы: от них сервер и папка */
  parents: Unit[];
  next: Place | null;
}

async function parentsOf(items: readonly Unit[], idsMax: number): Promise<Unit[]> {
  const out = new Map<string, Unit>();
  const seen = new Set(items.map((u) => u.uid));
  let next = items;
  while (next.length) {
    const ids = [...new Set(next.flatMap((u) => u.parentId ?? []))].filter((id) => !seen.has(id) && !out.has(id));
    next = ids.length ? await unitsByIds(ids, idsMax) : [];
    for (const u of next) out.set(u.uid, u);
  }
  return [...out.values()];
}

/** Всё, где есть хоть одно из слов: первое слово, список которого короче страницы. Все слова частые — null. */
async function wholeOf(where: ListUnitsParams, words: readonly string[], signal: AbortSignal): Promise<Unit[] | null> {
  for (const q of words) {
    const items: Unit[] = [];
    let cursor: string | undefined;
    do {
      const page = await listUnits({ ...where, q, limit: PAGE, ...(cursor && { cursor }) }, { signal });
      items.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor && items.length < PAGE);
    if (!cursor) return items;
  }
  return null;
}

/** Отбор страницами. С поиском — запросы qs друг за другом. */
const pagesQuery = (where: ListUnitsParams, qs: readonly ServerQuery[] | null, idsMax: number) =>
  infiniteQueryOptions({
    queryKey: ["units", "domain", where, qs],
    staleTime: 0,
    queryFn: async ({ pageParam, signal }): Promise<Page> => {
      const items: Unit[] = [];
      let place: Place;
      if (pageParam) place = pageParam;
      else {
        // Редкое слово сразу даёт полный ответ; частые слова читаем страницами: фраза, потом самое точное слово
        const left: string[] = [];
        for (const { phrase, words } of qs ?? []) {
          const whole = words.length > 1 ? await wholeOf(where, words, signal) : null;
          if (whole) items.push(...whole);
          else left.push(...new Set([phrase, words[0] ?? phrase]));
        }
        place = { left: qs ? left : [undefined], cursor: undefined };
      }
      while (place.left.length && items.length < PAGE) {
        const [q, ...rest]: (string | undefined)[] = place.left;
        // Сервер ищет частями: страница бывает неполной, а nextCursor живым. Читаем, пока не наберём свою
        const page: ListUnits200 = await listUnits(
          { ...where, ...(q && { q }), limit: PAGE - items.length, ...(place.cursor && { cursor: place.cursor }) },
          { signal },
        );
        items.push(...page.items);
        place = page.nextCursor ? { ...place, cursor: page.nextCursor } : { left: rest, cursor: undefined };
      }
      return { items, parents: await parentsOf(items, idsMax), next: place.left.length ? place : null };
    },
    // null — чтение ещё не начато
    initialPageParam: null as Place | null,
    getNextPageParam: (page) => page.next,
  });

/** Камеры и оборудование одного отбора, страницами. */
function useDevicePages(domainId: string, qs: readonly ServerQuery[] | null, enabled: boolean) {
  const client = useQueryClient();
  const system = useSystem();
  const { idsMax } = system.limits;
  const known = KINDS.filter((k) => system.kinds.has(k));
  const ofCameras = pagesQuery({ domainId, implements: "vms.camera/1" }, qs, idsMax);
  const ofHardware = pagesQuery({ domainId, kind: known.join(",") }, qs, idsMax);
  const cameras = useInfiniteQuery({ ...ofCameras, enabled });
  const hardware = useInfiniteQuery({ ...ofHardware, enabled: enabled && known.length > 0 });
  const reads = [
    { read: cameras, queryKey: ofCameras.queryKey },
    ...(known.length ? [{ read: hardware, queryKey: ofHardware.queryKey }] : []),
  ];
  const pages = reads.flatMap(({ read }) => read.data?.pages ?? []);
  const unread = reads.filter(({ read }) => read.hasNextPage || read.error);
  const next = () => {
    for (const { read, queryKey } of unread)
      // Курсор протух — отбор читается с начала
      if (read.error instanceof ApiError && read.error.problem?.code === "INVALID_CURSOR")
        void client.resetQueries({ queryKey, exact: true });
      else if (read.hasNextPage) void read.fetchNextPage();
      else void read.refetch();
  };
  const busy = enabled && reads.some(({ read }) => read.isFetchingNextPage || (read.isFetching && !read.data));
  return {
    ready: reads.every(({ read }) => read.data),
    items: pages.flatMap((p) => p.items),
    parents: pages.flatMap((p) => p.parents),
    busy,
    error: busy || !enabled ? null : (reads.find(({ read }) => read.error)?.read.error ?? null),
    more: unread.length ? next : null,
  };
}

/** Устройства домена страницами: в большом домене их сотни тысяч. Чего страницы ещё не дали, по словам q ищет сервер. */
export function useDomainUnits(domainId: string, q: string) {
  const typed = q.trim();
  const words = usePaused(typed);
  const read = useDevicePages(domainId, null, true);
  const partly = read.more !== null;
  const asks = typed !== "" && read.ready && partly;
  const found = useDevicePages(domainId, serverQueries(words), asks && words !== "");
  const all = asks ? [read, found] : [read];
  // Отказ и «Повторить» — от одного чтения
  const failed = all.find((r) => r.error);
  // Страницы частого слова повторяют прочитанное: «Искать дальше» продолжает и поиск, и чтение
  const further = found.more && (() => [found.more, read.more].forEach((go) => go?.()));
  return {
    ready: read.ready,
    devices: [...new Map(all.flatMap((r) => r.items).map((u) => [u.uid, u])).values()],
    parents: all.flatMap((r) => r.parents),
    busy: all.some((r) => r.busy) || (asks && words !== typed),
    error: failed?.error ?? null,
    /** В домене есть непрочитанное */
    partly,
    /** Искал сервер: whole — весь домен, part — ещё не весь */
    asked: asks ? (found.more ? ("part" as const) : ("whole" as const)) : null,
    more: failed ? failed.more : asks ? further : read.more,
  };
}

/** Находки сети, которых в домене ещё нет. Домен прочитан не весь — про адрес спрашиваем сервер. */
export function useNewcomers(
  domainId: string,
  candidates: readonly DiscoveryCandidate[],
  devices: readonly Unit[],
  partly: boolean,
): DiscoveryCandidate[] {
  const system = useSystem();
  const client = useQueryClient();
  const taken = new Set(devices.flatMap(({ properties: { ip, mac } }) => [ip, mac].map(String)));
  const fresh = candidates.filter((c) => !taken.has(c.ip) && !taken.has(c.mac));
  const ips = partly ? [...new Set(fresh.map((c) => c.ip).filter(Boolean))].sort() : [];
  const kind = [...system.kinds.keys()].filter((k) => KINDS.includes(k) || isOf(system, k, "vms.camera/1")).join(",");
  // Ключ вне «units»: каждый адрес — обход домена на сервере, общее обновление списков его не повторяет
  const { data: free } = useQuery({
    queryKey: ["add", "free", domainId, kind, ips],
    enabled: ips.length > 0,
    // Адреса проверяет заново каждое открытие; ответ по адресу живёт минуту
    staleTime: 0,
    placeholderData: (before: string[] | undefined, query) => (query?.queryKey[2] === domainId ? before : undefined),
    queryFn: async ({ signal }) => {
      const out: string[] = [];
      for (let i = 0; i < ips.length && !signal.aborted; i += AT_ONCE) {
        const part = ips.slice(i, i + AT_ONCE);
        const busy = await Promise.all(
          part.map((ip) =>
            client
              .query({
                queryKey: ["add", "address", domainId, kind, ip],
                staleTime: 60_000,
                queryFn: () => isTaken({ domainId, kind, q: ip }, ip),
              })
              // Один отказ не прячет находку и остальные: адрес ещё проверит сервер при добавлении
              .catch(() => false),
          ),
        );
        out.push(...part.filter((_, at) => !busy[at]));
      }
      return out;
    },
  });
  // Пока сервер не ответил, находку не предлагаем: она может быть уже в системе
  return partly ? fresh.filter((c) => !c.ip || free?.includes(c.ip)) : fresh;
}

async function isTaken(params: ListUnitsParams, ip: string): Promise<boolean> {
  let cursor: string | undefined;
  do {
    const page = await listUnits({ ...params, limit: PAGE, ...(cursor && { cursor }) });
    if (page.items.some((u) => u.properties["ip"] === ip)) return true;
    cursor = page.nextCursor;
  } while (cursor);
  return false;
}

/** Значение после паузы в наборе. */
function usePaused(value: string): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setPaused(value), TYPING);
    return () => clearTimeout(timer);
  }, [value]);
  return paused;
}
