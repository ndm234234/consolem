import type { Query, QueryClient } from "@tanstack/react-query";
import type { ListUnitsParams, StreamMessage } from "../api/gen/contract.schemas";
import { kindsQuery } from "../kinds/queries";
import { uidsIn } from "./liveLists";

/**
 * Числа на кнопках срезов — длины списков first: серверов, хранилищ и детекторов. Ответ — могли ли события изменить
 * число; undefined — список не для числа: мастер, окно выбора, отметки другого среза.
 *
 * О сервере, хранилище и распознавателе событие приходит всем. О детекторе — только тем, кто наблюдает его камеру:
 * остальным сервер называет ветку камеры. Правка и состояние самой камеры называют её сервер и область. Ради них список
 * не читаем: он бывает в мегабайт, а состояния меняются каждую секунду.
 */
export function countsTouched(client: QueryClient, batch: readonly StreamMessage[]) {
  const kinds = client.getQueryData(kindsQuery.queryKey)?.list.items ?? [];
  const kindsOf = (profile: string) => kinds.filter((k) => k.implements?.includes(profile)).map((k) => k.kind);
  const servers = kindsOf("vms.server/1");
  const detectors = kindsOf("vms.detector/1");
  const listKinds = ({ implements: profile, kind }: ListUnitsParams) => {
    if (profile === "vms.server/1") return servers;
    if (profile === "vms.archive/1") return kindsOf(profile);
    const own = kind?.split(",") ?? [];
    return own.some((k) => detectors.includes(k)) ? own : [];
  };

  const seen = batch.filter(
    (m) => m.type === "entity.created" || (m.type === "entity.changed" && !m.payload?.["status"]),
  );
  // Сервер перенесли в другую область — с ним ушли его хранилища и детекторы, а событие только о нём
  const serverMoved = seen.some((m) => m.type === "entity.changed" && servers.includes(m.kind ?? ""));
  const uids = (queryKey: unknown[]) => client.getQueriesData({ queryKey }).flatMap(([, data]) => uidsIn(data));
  const places = new Set([...uids(["units", "domains"]), ...uids(["units", "first", { implements: "vms.server/1" }])]);
  const underCamera = batch.some(
    (m) => m.type === "tree.changed" && m.layout === "detectors" && m.parentIds?.some((id) => !places.has(id)),
  );

  return ({ queryKey: [, , params, max], state: { data } }: Query): boolean | undefined => {
    const of = params as ListUnitsParams;
    const own = listKinds(of);
    if (!own.length) return undefined;
    const listed = uidsIn(data);
    // На кнопке «1000+»: новый объект её не изменит
    if (listed.length > Number(max)) return false;
    return (
      (of.kind !== undefined && underCamera) ||
      (of.domainId !== undefined && serverMoved) ||
      seen.some((m) => own.includes(m.kind ?? "") && !listed.includes(m.entityId ?? ""))
    );
  };
}
