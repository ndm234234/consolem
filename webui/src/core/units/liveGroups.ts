import { hashKey, type InfiniteData, type Query, type QueryClient } from "@tanstack/react-query";
import type { StreamMessage, TreeNode } from "../api/gen/contract.schemas";
import { kindsQuery } from "../kinds/queries";
import { deletedIn, newsOf, type Touched } from "./livePlaces";
import { readServices, SERVERS_AT_ONCE, type BranchPage, type BranchRef } from "./queries";

/**
 * Группы, которые собирает сама консоль: «Без папки», «Без записи», «Службы»… Сервер их не знает, и tree.changed их не
 * назовёт: по нему видно только, где в области что-то изменилось, хотя бы и состояние. Следим за открытыми: закрытую
 * группу читают, когда её открывают (branchQuery).
 */

/** Не чаще: tree.changed приходит раз в секунду, а в группе бывают тысячи камер */
const PAUSE = 3000;
/** После долгого чтения и пауза долгая: чтение занимает не больше десятой доли времени */
const SHARE = 10;
/** …но не дольше: компьютер мог уснуть посреди чтения */
const PAUSE_MAX = 30_000;

/** Что в группе устарело; null — ничего. */
type News = (query: Query) => Touched | null;
interface Reading {
  /** Устарело с начала чтения: всё или только то, что на этих серверах и прямо в области */
  stale: ReadonlySet<string> | "all" | null;
}

/** Отбор группы консоли; у ветки сервера его нет. */
const groupOf = ({ meta }: Query) => {
  const { units, underServers = "" } = (meta ?? {}) as Pick<BranchRef, "units" | "underServers">;
  return units && { units, underServers };
};
export const isGroup = (query: Query) => groupOf(query) !== undefined;
const pagesOf = ({ state: { data } }: Query) => (data as InfiniteData<BranchPage> | undefined)?.pages ?? [];

/** Что пачка сделала с группой. touched — createServerHomes().touchedIn */
export function groupNews(
  client: QueryClient,
  batch: readonly StreamMessage[],
  touched: (domain: string) => Touched | null,
): News {
  const { kindsOf, seen } = newsOf(client, batch);
  const deleted = deletedIn(batch);
  const has = (type: StreamMessage["type"], kinds: readonly string[]) =>
    batch.some((m) => m.type === type && kinds.includes(m.kind ?? ""));
  // Папку или хранилище удалили — их камеры перешли в группу
  const folderGone = has("entity.deleted", kindsOf("core.folder/1"));
  const archiveGone = has("entity.deleted", kindsOf("vms.archive/1"));
  // В системе без серверов у объекта без папки места в раскладке нет: о нём скажет только его событие
  const kinds = client.getQueryData(kindsQuery.queryKey)?.list.items ?? [];
  const foldered = kinds.filter((k) => k.capabilities?.includes("folders")).map((k) => k.kind);
  const refoldered = seen.some((m) => foldered.includes(m.kind ?? ""));

  return (query) => {
    const { units = {}, underServers = "" } = groupOf(query) ?? {};
    const { domainId = "", kind = "", noFolder, noRecord, noArchive } = units;
    // Самой области уже нет: читать нечего
    if (deleted.has(domainId)) return null;
    const changed =
      pagesOf(query).some((p) => p.items.some((n) => deleted.has(n.id))) ||
      (noFolder === true && (folderGone || refoldered)) ||
      ((noRecord === true || noArchive === true) && archiveGone) ||
      has("entity.created", `${kind},${underServers}`.split(",").filter(Boolean));
    return changed ? "all" : touched(domainId);
  };
}

/** Открытые группы, в которых что-то устарело: читаем их снова. */
export function createGroupReads(client: QueryClient) {
  /** Читаются или ждут паузу */
  const busy = new Map<string, Reading>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;

  const pause = (ms: number) =>
    new Promise<void>((ok) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        ok();
      }, ms);
      timers.add(timer);
    });

  async function readAgain({ queryKey, queryHash }: Query, reading: Reading) {
    const open = () => client.getQueryCache().find({ queryKey, exact: true, type: "active" });
    for (let query = open(); query && reading.stale; query = open()) {
      const started = Date.now();
      const { stale } = reading;
      const later = stale === "all" ? [] : [...stale];
      const servers = later.splice(0, SERVERS_AT_ONCE);
      reading.stale = later.length ? new Set(later) : null;
      if (stale === "all" || (await servicesChanged(query, servers))) {
        // Прочитаем всё, а значит, и то, что назвали до сих пор
        reading.stale = null;
        await client.invalidateQueries({ queryKey, exact: true }, { cancelRefetch: false });
      }
      if (stopped) return;
      await pause(Math.min(Math.max((Date.now() - started) * SHARE, PAUSE), PAUSE_MAX));
    }
    busy.delete(queryHash);
  }

  return {
    touch(news: News) {
      for (const query of client.getQueryCache().findAll({ queryKey: ["tree"], type: "active", predicate: isGroup })) {
        const stale = news(query);
        if (!stale) continue;
        const running = busy.get(query.queryHash);
        const reading = running ?? { stale: null };
        const was = reading.stale ?? [];
        // По частям читаем только «Службы»
        const partly = stale !== "all" && was !== "all" && groupOf(query)?.underServers;
        reading.stale = partly ? new Set([...was, ...stale]) : "all";
        if (running) continue;
        busy.set(query.queryHash, reading);
        void readAgain(query, reading);
      }
    },
    stop() {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
    },
  };
}

/** «Службы» целиком — запрос на каждый сервер области: сначала спрашиваем только о названных. */
async function servicesChanged(query: Query, named: readonly string[]): Promise<boolean> {
  const group = groupOf(query);
  const pages = pagesOf(query);
  // Прочитать ещё не удалось: сравнить не с чем
  if (!group || !pages.length) return true;
  // Прочитано не всё: о серверах следующих страниц не спрашиваем, а сама область могла и не кончиться
  const more = pages.at(-1)?.nextCursor !== undefined;
  const read = new Set(pages.flatMap((p) => p.servers ?? []));
  const servers = more ? named.filter((uid) => read.has(uid)) : named;
  const shown = pages.flatMap((p) => p.items);
  try {
    const now = await readServices(group, servers);
    return [null, ...servers].some((at) => {
      const under = (list: readonly TreeNode[]) => list.filter((n) => n.parentId === at);
      const was = under(shown);
      const is = under(now);
      return hashKey(was) !== hashKey(more && !read.size ? is.slice(0, was.length) : is);
    });
  } catch {
    return true;
  }
}
