import type { Query, QueryClient } from "@tanstack/react-query";
import type { ListUnitsParams, StreamMessage } from "../api/gen/contract.schemas";
import type { News } from "./liveGroups";
import { foldersIn, looseIn, parentsIn, uidsIn } from "./liveLists";
import { deletedIn, newsOf, refolderedIn, rowsTouched, type Touched } from "./livePlaces";

const CAMERA = "vms.camera/1";
const STREAM = "vms.stream/1";
const ACS = "vms.acs/1";

/**
 * Таблицы устройств: сервера, домена, объектов СКУД и папки со всеми вложенными. Чужой новый объект событие называет
 * только тем, кто наблюдает его место. Остальным приходит tree.changed: что-то изменилось на сервере, в папке или в
 * устройстве, где объект стоит, хотя бы и состояние. По этим местам и видно, что таблица устарела.
 */

/** Отбор таблицы; null — это не таблица. У папки со всеми вложенными отбора нет, только «без папки» у домена.
 *  Потоки домена — столбцы таблицы сервера. */
function whereOf({ queryKey: [root, what, params], state: { data } }: Query): ListUnitsParams | null {
  if (root !== "units") return null;
  if (what === "nested") {
    const domainId = looseIn(data);
    return domainId === undefined ? {} : { domainId };
  }
  const where = (params ?? {}) as ListUnitsParams;
  if (what === "contents" || what === "domain") return where;
  const whole = Object.keys(where).every((key) => key === "implements" || key === "domainId");
  return what === "all" && whole && [ACS, STREAM].includes(where.implements ?? "") ? where : null;
}

export const isTable = (query: Query) => whereOf(query) !== null;

/** Места, от которых зависят строки, кроме серверов домена: их знает touched. */
function placesOf(client: QueryClient, { queryKey: [, what], state: { data } }: Query, where: ListUnitsParams) {
  if (what === "nested") return new Set(foldersIn(data));
  const { serverId, domainId } = where;
  if (serverId !== undefined) return new Set([serverId, ...parentsIn(data)]);
  // Регистратор, папка, контроллер: чей он, видно по всему, что об этом домене прочитано
  const read = client.getQueriesData({
    queryKey: ["units"],
    predicate: ({ queryKey: [, list, of] }) =>
      (list === "all" || list === "domain") && (of as ListUnitsParams | undefined)?.domainId === domainId,
  });
  return new Set(read.flatMap(([, list]) => [...uidsIn(list), ...parentsIn(list)]));
}

/** Что пачка сделала с таблицей. touched — createServerHomes().touchedIn */
export function tableNews(
  client: QueryClient,
  batch: readonly StreamMessage[],
  touched: (domain: string) => Touched | null,
): News {
  const { kindsOf, seen } = newsOf(client, batch);
  const rows = rowsTouched(batch);
  const refoldered = refolderedIn(client, batch);
  const deleted = deletedIn(batch);
  const named = batch.flatMap((m) => (m.type === "tree.changed" ? (m.parentIds ?? []) : []));
  const created = batch.flatMap((m) => (m.type === "entity.created" ? (m.kind ?? []) : []));
  return (query) => {
    const where = whereOf(query);
    if (!where) return null;
    const { queryKey, state } = query;
    const nested = queryKey[1] === "nested";
    const { domainId = "", serverId = "", kind, implements: profile = "" } = where;
    // Самого сервера, домена или папки уже нет: читать нечего
    if ([domainId, serverId, nested ? String(queryKey[2]) : ""].some((id) => deleted.has(id))) return null;
    if (rows(state.data) || created.some((k) => (kind?.split(",") ?? kindsOf(profile)).includes(k))) return "all";
    if (profile === STREAM) {
      // Поток заводят вместе с камерой, и своего события у него нет. Камера новая или её перевели сюда. Потоков в домене
      // тысячи: ради чужих состояний их не читаем
      const known = new Set(parentsIn(state.data));
      const cameras = kindsOf(CAMERA);
      return seen.some((m) => cameras.includes(m.kind ?? "") && !known.has(m.entityId ?? "")) ? "all" : null;
    }
    if (domainId && (touched(domainId) || (nested && refoldered))) return "all";
    if (!named.length) return null;
    const places = placesOf(client, query, where);
    return named.some((id) => places.has(id)) ? "all" : null;
  };
}
