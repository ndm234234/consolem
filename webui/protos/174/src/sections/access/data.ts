import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  getAccess,
  listAccessGroups,
  listAccessKeys,
  listAccessUsers,
  listRoleObjects,
  listRules,
  listUnits,
} from "../../core/api/gen/contract";
import type { AccessFailedObject, RoleRow, Rule, Unit } from "../../core/api/gen/contract.schemas";
import { useDomains } from "../../core/domain/domain";
import { isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { scenarioKinds, withNames } from "../../core/rules";
import { allUnits, unitsByIds } from "../../core/units/lists";
import { withRules } from "../../form/twoFactor/stub";
import type { Folder, Folders } from "./levels";
import { omit, type AccessState } from "./model";

export interface Snapshot {
  version: string;
  state: AccessState;
  /** Где права роли ещё не применились */
  spread: { role: string; cluster: string; state: string }[];
  /** Права на объекты, которые не дошли до их серверов */
  failed: readonly AccessFailedObject[];
}
interface Page<T> {
  items: T[];
  nextCursor?: string;
}
type Ask = { limit: number; cursor?: string };
/** Перечень целиком, страницами. */
export const readAll = async <T>(read: (ask: Ask) => Promise<Page<T>>, limit: number): Promise<T[]> =>
  (await readPages(read, limit)).items;
/** Не больше max страниц; cut — за ними есть ещё. */
async function readPages<T>(read: (ask: Ask) => Promise<Page<T>>, limit: number, max = Infinity) {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < max; n++) {
    const page = await read({ limit, ...(cursor !== undefined && { cursor }) });
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor === undefined) break;
  }
  return { items, cut: cursor !== undefined };
}

export const ACCESS = ["access"] as const;
/** Права целиком. Черновик сверяет все записи, поэтому люди и группы читаются до конца. */
export const accessQuery = ({ can, limits: { pageMax } }: Pick<System, "can" | "limits">) =>
  queryOptions({
    queryKey: ACCESS,
    queryFn: async (): Promise<Snapshot> => {
      // Версия — первой: если права сменились по ходу чтения, «Применить» получит отказ, а не затрёт чужое
      const { version, roles, catalogs, failedObjects: failed = [] } = await getAccess();
      const [users, groups, full] = await Promise.all([
        readAll(listAccessUsers, pageMax),
        // Система без групп не объявляет их перечня (с 0.77.0)
        can("listAccessGroups") ? readAll(listAccessGroups, pageMax) : [],
        Promise.all(roles.map((r) => readRole(r, pageMax))),
      ]);
      const spread = roles.flatMap((r) =>
        (r.spread ?? []).map(({ cluster, state }) => ({ role: r.name, cluster, state })),
      );
      return { version, spread, failed, state: { ...withRules(full, users), groups, catalogs } };
    },
  });
async function readRole(row: RoleRow, pageMax: number) {
  const rows = row.objectAccessCount ? await readAll((ask) => listRoleObjects(row.id, ask), pageMax) : [];
  const objectAccess = Object.fromEntries(rows.map((x) => [x.objectId, x.levels as Record<string, string>]));
  return { ...omit(row, "objectAccessCount", "spread"), objectAccess };
}

export const keysQuery = (pageMax: number, userId?: string) =>
  queryOptions({
    queryKey: ["accessKeys", userId ?? null],
    staleTime: 60_000,
    queryFn: async () => {
      let maxPerUser: number | undefined;
      const items = await readAll(async (ask) => {
        const page = await listAccessKeys({ ...ask, ...(userId && { userId }) });
        maxPerUser = page.maxPerUser;
        return page;
      }, pageMax);
      return { items, maxPerUser };
    },
  });

/** Папки доменов по порядку дерева; корневая папка — сам домен. */
export function useFolders() {
  const { limits } = useSystem();
  const domains = useDomains();
  const units = useQuery({
    queryKey: ["units", "folders"],
    staleTime: 60_000,
    queryFn: () => readAll((ask) => listUnits({ ...ask, implements: "core.folder/1" }), limits.pageMax),
  });
  const folders = useMemo((): Folders | null => {
    if (!units.data || domains.isLoading || domains.error) return null;
    const list: Folder[] = [];
    // Порядок дерева: папка, которая пришла раньше своей папки выше, встаёт после остальных
    const inside = new Map((domains.data ?? []).map((d): [string, Unit[]] => [d.uid, []]));
    for (let left = units.data; left.length;) {
      const wait = left.filter((u) => {
        const place = inside.get(u.parentId ?? u.domainId ?? "");
        place?.push(u);
        if (place) inside.set(u.uid, []);
        return !place;
      });
      if (wait.length === left.length) break;
      left = wait;
    }
    const add = (folder: Folder) => {
      list.push(folder);
      for (const u of inside.get(folder.id) ?? [])
        add({ id: u.uid, name: u.name, parent: folder.id, domain: folder.domain, depth: folder.depth + 1 });
    };
    for (const d of domains.data ?? []) add({ id: d.uid, name: d.name, parent: null, domain: d.uid, depth: 0 });
    return new Map(list.map((f) => [f.id, f]));
  }, [units.data, domains.data, domains.isLoading, domains.error]);
  const refetch = () => Promise.all([units.refetch(), domains.refetch()]);
  return { folders, error: units.error ?? domains.error, refetch };
}

// Больше не читаем: расчёт последствий покажет прочитанное
const MAX_PAGES = 20;
const TARGETS = ["units", "accessTargets"];
/** Объекты, по которым считают итоговый доступ и последствия: читаются, когда понадобились. */
export function unitsQuery(system: System) {
  const { can, limits } = system;
  return queryOptions({
    queryKey: TARGETS,
    staleTime: 60_000,
    queryFn: async () => {
      const [{ items: units, cut }, rules] = await Promise.all([
        readPages((ask) => listUnits(ask), limits.pageMax, MAX_PAGES),
        can("listRules") ? listRules().then((r) => r.items) : [],
      ]);
      const own = scenarioKinds(system);
      const scenarios = units.filter((u) => own.includes(u.kind));
      return {
        // Система больше предела: прочитана только часть объектов
        cut,
        units: units.filter((u) => !isOf(system, u.kind, "vms.stream/1")).map(brief),
        rules: withNames(rules, scenarios).map(named),
      };
    },
  });
}
/** Только объекты исключений и те, под кем они стоят: ради них всю систему не читаем. */
export function exceptionsQuery(system: System, keys: readonly string[]) {
  const { can, limits } = system;
  return queryOptions({
    queryKey: ["units", "accessExceptions", keys],
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ client }) => {
      // Весь перечень уже прочитан: по одному спрашиваем только то, чего в нём нет
      const all = client.getQueryState<{ units: UnitBrief[] }>(TARGETS);
      const read = new Map((all?.isInvalidated ? [] : (all?.data?.units ?? [])).map((u) => [u.uid, u]));
      const units: UnitBrief[] = [];
      const asked = new Set<string>();
      let ids = keys.filter((k) => !/^(plug|macro):/.test(k)).map((k) => k.replace("vw:", ""));
      while (ids.length) {
        for (const id of ids) asked.add(id);
        const missing = ids.filter((id) => !read.has(id));
        const found = [
          ...ids.flatMap((id) => read.get(id) ?? []),
          ...(missing.length ? (await unitsByIds(missing, limits.idsMax)).map(brief) : []),
        ];
        units.push(...found);
        ids = [...new Set(found.flatMap((u) => [u.parentId ?? [], u.serverId ?? []].flat()))].filter(
          (id) => !asked.has(id),
        );
      }
      const macros = can("listRules") && keys.some((k) => k.startsWith("macro:"));
      const own = macros ? scenarioKinds(system) : [];
      const [rules, scenarios] = await Promise.all([
        macros ? listRules().then((r) => r.items) : [],
        own.length ? allUnits({ kind: own.join(",") }) : [],
      ]);
      return { cut: false, units, rules: withNames(rules, scenarios).map(named) };
    },
  });
}
const serverId = ({ properties: { serverId: id } }: Unit) => (typeof id === "string" ? id : undefined);
const brief = (unit: Unit) => {
  const { uid, kind, name, parentId, domainId, folders, properties, status } = unit;
  return {
    uid,
    kind,
    name,
    short: properties["short"],
    parentId,
    domainId,
    folders,
    serverId: serverId(unit),
    offline: status?.link === "offline",
  };
};
const named = ({ id, name, start }: Rule) => ({ id, name, start });
export type RuleBrief = ReturnType<typeof named>;
export type UnitBrief = ReturnType<typeof brief>;
