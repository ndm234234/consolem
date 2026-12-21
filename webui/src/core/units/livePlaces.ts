import type { InfiniteData, Query, QueryClient } from "@tanstack/react-query";
import type { GetTreeChildren200, ListUnitsParams, StreamMessage, Unit } from "../api/gen/contract.schemas";
import { kindsQuery } from "../kinds/queries";
import { uidsIn } from "./liveLists";
import type { BranchRef } from "./queries";

const DOMAIN = "core.domain/1";
const FOLDER = "core.folder/1";
const SERVER = "vms.server/1";
const ARCHIVE = "vms.archive/1";
// Списки этих профилей консоль читает целиком: плитки и выбор домена, места в формах. О таких объектах событие
// приходит всем, а не только наблюдающим, и меняют их редко
const PLACES = [DOMAIN, FOLDER, SERVER, ARCHIVE];

/** Что в пачке нового: виды профиля, созданные и изменённые объекты (состояние — не правка). */
export function newsOf(client: QueryClient, batch: readonly StreamMessage[]) {
  const kinds = client.getQueryData(kindsQuery.queryKey)?.list.items ?? [];
  const kindsOf = (profile: string) => kinds.filter((k) => k.implements?.includes(profile)).map((k) => k.kind);
  const seen = batch.filter(
    (m) => m.type === "entity.created" || (m.type === "entity.changed" && !m.payload?.["status"]),
  );
  return { kindsOf, seen };
}
export const deletedIn = (batch: readonly StreamMessage[]) =>
  new Set(batch.flatMap((m) => (m.type === "entity.deleted" ? (m.entityId ?? []) : [])));

/**
 * Переезды серверов между областями. С сервером уходит всё, что на нём, а событие приходит только о нём, и перенос в нём не
 * отличить от правки: область сравниваем. Прежнюю помним сами — к событию списки могли уже перечитать.
 */
export function createServerHomes(client: QueryClient) {
  const homes = new Map<string, string | null>();
  const lists = ({ queryKey: [, what, params] }: Query) =>
    (what === "first" || what === "all") && (params as ListUnitsParams | undefined)?.implements === SERVER;
  return {
    /** Серверы, которые изменила пачка. Зовут до того, как списки прочитают заново. */
    changedIn(batch: readonly StreamMessage[]) {
      for (const [, list = []] of client.getQueriesData<Unit[]>({ queryKey: ["units"], predicate: lists }))
        for (const { uid, domainId = null } of list) if (!homes.has(uid)) homes.set(uid, domainId);
      const { kindsOf, seen } = newsOf(client, batch);
      const servers = kindsOf(SERVER);
      const changed = seen.filter((m) => m.type === "entity.changed" && servers.includes(m.kind ?? ""));
      return new Set(changed.flatMap((m) => m.entityId ?? []));
    },
    /** Области, из которых серверы ушли и в которые пришли. */
    movedBetween(servers: readonly Unit[]) {
      const domains = new Set<string>();
      for (const { uid, domainId = null } of servers) {
        const was = homes.get(uid) ?? null;
        if (was === domainId) continue;
        homes.set(uid, domainId);
        for (const domain of [was, domainId]) if (domain !== null) domains.add(domain);
      }
      return domains;
    },
  };
}
/** Читает ли запрос одну из этих областей: у группы дерева область — в отборе, у списка — в ключе. */
export const readsDomain =
  (domains: ReadonlySet<string>) =>
  ({ queryKey: [root, ...key], meta }: Query) =>
    (root === "tree" ? [meta?.["units"]] : key).some((part) =>
      domains.has(typeof part === "string" ? part : ((part as ListUnitsParams | null | undefined)?.domainId ?? "")),
    );

/**
 * Ветки дерева, которые изменились, а tree.changed их не назовёт. У верха дерева нет uid. Групп, которые собирает сама
 * консоль («Без папки», «Без записи», «Службы»…), на сервере нет: их объекты — отбор GET /units (BranchRef.units).
 */
export function unnamedBranches(client: QueryClient, batch: readonly StreamMessage[]) {
  const { kindsOf } = newsOf(client, batch);
  const deleted = deletedIn(batch);
  const created = batch.flatMap((m) => (m.type === "entity.created" ? (m.kind ?? "") : []));
  const gone = (profile: string) =>
    batch.some((m) => m.type === "entity.deleted" && kindsOf(profile).includes(m.kind ?? ""));
  // Папку или хранилище удалили — их камеры перешли в группу
  const [folderGone, archiveGone] = [gone(FOLDER), gone(ARCHIVE)];
  return ({ queryKey: [, , id], state: { data }, meta }: Query): boolean => {
    const rows = (data as InfiniteData<GetTreeChildren200> | undefined)?.pages.flatMap((p) => p.items) ?? [];
    if (rows.some((n) => deleted.has(n.id))) return true;
    const { units, underServers = "" } = (meta ?? {}) as Pick<BranchRef, "units" | "underServers">;
    if (units) {
      const kinds = units.kind ? `${units.kind},${underServers}`.split(",") : [];
      return (
        (units.noFolder === true && folderGone) ||
        ((units.noRecord === true || units.noArchive === true) && archiveGone) ||
        created.some((kind) => kinds.includes(kind))
      );
    }
    // Наверху — домены; верх ещё не прочитан или пуст — им может стать любой новый объект
    return id === null && created.some((kind) => !rows.length || rows.some((n) => n.kind === kind));
  };
}

/** Списки мест и служб без другого отбора, кроме домена: событие назвало объект, которого в списке ещё нет. */
export function placesTouched(client: QueryClient, batch: readonly StreamMessage[]) {
  const { kindsOf, seen } = newsOf(client, batch);
  const deleted = deletedIn(batch);
  // Переезд сервера находит createServerHomes: правка сервера другой области списки этой не меняет
  const servers = kindsOf(SERVER);
  const inDomain = seen.filter((m) => m.type === "entity.created" || !servers.includes(m.kind ?? ""));
  return ({ queryKey: [, what, params], state: { data, fetchStatus } }: Query): boolean => {
    if (what !== "all" && what !== "domains") return false;
    const of: ListUnitsParams = what === "domains" ? { implements: DOMAIN } : (params ?? {});
    const { implements: profile = "", kind, domainId, ...rest } = of;
    const own = kind?.split(",") ?? (PLACES.includes(profile) ? kindsOf(profile) : []);
    if (!own.length || Object.keys(rest).length) return false;
    const listed = uidsIn(data);
    const news = domainId === undefined ? seen : inDomain;
    return (
      news.some((m) => own.includes(m.kind ?? "") && !listed.includes(m.entityId ?? "")) ||
      // Список читают прямо сейчас — ответ мог уйти раньше удаления
      (fetchStatus !== "idle" && deleted.size > 0)
    );
  };
}
