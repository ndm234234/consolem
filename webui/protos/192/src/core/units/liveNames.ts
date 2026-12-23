import type { Query, QueryClient } from "@tanstack/react-query";
import type { GetTreePaths200, StreamMessage, TreePathStep, Unit } from "../api/gen/contract.schemas";
import type { News } from "./liveGroups";
import { deletedIn, isPlace, newsOf } from "./livePlaces";

/**
 * Имена других объектов: сервер камеры, папка, хранилище, путь над карточкой. Сам объект на экране не изменился, и
 * события о нём нет: что имя устарело, видно только по событию объекта, который переименовали.
 */

/** Что прочитал запрос имён. Виды нужны, чтобы знать, о ком сервер напишет только наблюдающим */
export type Named = readonly (readonly [uid: string, name: string, kind: string])[];
export const namesKey = (uids: readonly string[]) => ["names", uids.join(",")] as const;

/** Объекты, прочитанные по uid ради имени и адреса: регистраторы камер, камеры трекера, чьи встроенные хранилища */
export const isByUid = ({ queryKey: [root, what] }: Query) =>
  root === "owners" || (root === "units" && (what === "ids" || what === "owners"));

/** Записи, которые называют объекты на экране. У плана ассистента имена те, с которыми его составили. */
export const isNamed = (query: Query) => {
  const [root, what, part] = query.queryKey;
  // Под ключом объекта лежат и его части: схема, порты
  const card = root === "unit" && part === undefined;
  return (root === "names" && what !== "assist") || root === "path" || card || isByUid(query);
};

/** Кого называет запись. useNames хранит строки, правила — словарь, путь — цепочки, остальные — сами объекты. */
function namedIn(data: unknown): (readonly [uid: string, kind: string])[] {
  const pair = (x: Unit | Named[number]) => ("uid" in x ? ([x.uid, x.kind] as const) : ([x[0], x[2]] as const));
  if (Array.isArray(data)) return (data as (Unit | Named[number])[]).map(pair);
  if (data instanceof Map) return [...(data as ReadonlyMap<string, Unit>).values()].map(pair);
  const { uid, kind, found, items } = (data ?? {}) as Partial<Unit> &
    Partial<GetTreePaths200> & { found?: ReadonlyMap<string, { kind: string }> };
  if (uid !== undefined && kind !== undefined) return [[uid, kind]];
  if (found) return [...found].map(([id, x]) => [id, x.kind]);
  return (items ?? []).flatMap(({ chains }) => chains.flat().map((step) => [step.id, step.kind] as const));
}

/** Что стоит над найденным в дереве: папки, серверы, регистраторы. Само найденное обновляет refreshRows. */
function aboveIn(data: unknown): string[] {
  const { pages = [] } = (data ?? {}) as { pages?: { chains: [string, TreePathStep[][]][] }[] };
  return pages.flatMap((p) => p.chains.flatMap(([, chains]) => chains.flatMap((c) => c.slice(0, -1).map((s) => s.id))));
}

/** Что пачка сделала с именами: объект изменили (состояние — не правка) или удалили. */
export function nameNews(client: QueryClient, batch: readonly StreamMessage[]): News {
  const { kindsOf, seen } = newsOf(client, batch);
  const deleted = deletedIn(batch);
  const edited = new Set(seen.flatMap((m) => (m.type === "entity.changed" ? (m.entityId ?? []) : [])));
  const archives = kindsOf("vms.archive/1");
  const stored = [...seen, ...batch.filter((m) => m.type === "entity.deleted")].some((m) =>
    archives.includes(m.kind ?? ""),
  );
  const moved = batch.some((m) => m.type === "tree.changed");
  return (query) => {
    const [root, what] = query.queryKey;
    // Хранилища домена: из них выбирают, и новые там тоже нужны
    if (root === "archives") return stored ? "all" : null;
    // Датчики домена с именами их камер: на экране их сотни, всех не наблюдаем, а о дереве событие приходит всем
    if (root === "units" && what === "inputs") return moved ? "all" : null;
    const touched = (uid: string) => edited.has(uid) || deleted.has(uid);
    if (root === "units" && what === "found") return aboveIn(query.state.data).some(touched) ? "all" : null;
    // Карточку объекта читают по его событию, ref — выбор в поле
    if (root === "unit" || !(isNamed(query) || root === "ref")) return null;
    // Имя удалённого ещё нужно: им отчёт называет, что удалили. Правилу нужно другое: объекта больше нет, и шаг — с ошибкой
    const stale = root === "names" && what !== "rules" ? (uid: string) => edited.has(uid) : touched;
    return namedIn(query.state.data).some(([uid]) => stale(uid)) ? "all" : null;
  };
}

/**
 * Кого наблюдать ради имени на экране: камеру замка, регистратор канала. О серверах, папках и хранилищах событие
 * приходит всем, а наблюдать их дорого: сервер пришлёт события всех устройств места.
 */
export function namedOnScreen(client: QueryClient): string[] {
  const place = isPlace(client);
  return client
    .getQueriesData({ type: "active", predicate: isNamed })
    .flatMap(([, data]) => namedIn(data))
    .flatMap(([uid, kind]) => (place(kind) ? [] : [uid]));
}
