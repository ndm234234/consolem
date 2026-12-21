import { queryOptions, useQuery } from "@tanstack/react-query";
import { listUnits } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { allPages, unitQuery } from "../../core/units/queries";

/** Серверы, на которых может работать правило. */
export const ruleServersQuery = queryOptions({
  queryKey: ["units", "rules", "servers"],
  queryFn: async () => {
    const all = await allPages((page) => listUnits({ implements: "vms.server/1", limit: 1000, ...page }));
    return all
      .filter((s) => s.properties["allocated"] !== false)
      .map(({ uid, name, domainId }) => ({ uid, name, domainId }));
  },
});

type Server = Pick<Unit, "uid"> & { domainId?: string | null | undefined };
// Детектор → камера → регистратор: дальше объекты не вкладывают
const DEPTH = 5;

/** Сервер, на котором работать правилу объекта (где объект заводят — form/add/entries.ts): он сам, его serverId или то же у предка. Нет такого — первый сервер его домена. */
export function homeOf(chain: readonly Unit[], servers: readonly Server[]): string | null {
  const known = new Set(servers.map((s) => s.uid));
  const near = chain.flatMap((u) => [u.uid, u.properties["serverId"], u.status?.observed?.["serverId"]]);
  const own = near.find((id): id is string => typeof id === "string" && known.has(id));
  const domain = chain[0]?.domainId ?? chain[0]?.uid;
  return own ?? servers.find((s) => !!domain && s.domainId === domain)?.uid ?? servers[0]?.uid ?? null;
}

/** Объект и его предки снизу вверх; объектов несколько (через запятую) — первый. Прочитать не вышло — ошибка: сервер по неполной цепочке не угадывать. */
export async function chainOf(read: (uid: string) => Promise<Unit>, units: string): Promise<Unit[]> {
  const chain: Unit[] = [];
  for (let up: string | null = units.split(",")[0] ?? ""; up !== null && chain.length < DEPTH;) {
    const unit: Unit = await read(up);
    chain.push(unit);
    up = unit.parentId;
  }
  return chain;
}

/** Сервер нового правила: сервер объекта, из которого правило завели (объектов несколько — первого), без объекта —
 * первый. Не прочитан — null: такое правило сервер относит к домену его целей. */
export function useHomeServer(unit: string | undefined): string | null {
  const servers = useQuery(ruleServersQuery).data;
  const chain = useQuery({
    queryKey: ["units", "rules", "home", unit],
    enabled: unit !== undefined,
    queryFn: ({ client }) => chainOf((uid) => client.query(unitQuery(uid)), unit ?? ""),
  }).data;
  if (!servers || (unit !== undefined && !chain)) return null;
  return homeOf(chain ?? [], servers);
}
