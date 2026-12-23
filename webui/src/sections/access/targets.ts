import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { UnitKind } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useDomainChoice } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery as listQuery } from "../../core/units/lists";
import { useAccess } from "./AccessProvider";
import { exceptionsQuery, unitsQuery, type RuleBrief, type UnitBrief } from "./data";
import { kindClasses, type Rules, type Target } from "./levels";
import { usePluginNames } from "./useWords";

interface Extra {
  plugins: readonly (readonly [string, string])[];
  rules: readonly RuleBrief[];
  wall: (server: string) => string;
  /** Папки по порядку дерева */
  folders: readonly string[];
}
/** Объекты, на которые дают права: объекты системы, видеостены серверов, плагины и правила. */
export function targetsOf(
  units: readonly UnitBrief[],
  kinds: ReadonlyMap<string, UnitKind>,
  rules: Rules,
  extra: Extra,
): Target[] {
  const order = new Map(extra.folders.map((id, i) => [id, i]));
  const byId = new Map(units.map((u) => [u.uid, u]));
  const is = (u: UnitBrief, profile: string) => kinds.get(u.kind)?.implements?.includes(profile) === true;
  // Папки объекта — его и всех, под кем он стоит: канал лежит там же, где его устройство
  const foldersOf = (u: UnitBrief): string[] => {
    const found = new Set<string>();
    const seen = new Set<string>();
    for (let at: UnitBrief | undefined = u; at && !seen.has(at.uid); at = byId.get(at.parentId ?? "")) {
      seen.add(at.uid);
      for (const f of at.folders ?? []) found.add(f);
    }
    if (found.size) return [...found].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    return u.domainId ? [u.domainId] : [];
  };
  // Сервер: сам объект, его serverId или сервер тех, под кем он стоит
  const serverOf = (u: UnitBrief): Target["server"] => {
    const seen = new Set<string>();
    for (let at: UnitBrief | undefined = u; at && !seen.has(at.uid); at = byId.get(at.parentId ?? "")) {
      seen.add(at.uid);
      const found = is(at, "vms.server/1") ? at : byId.get(at.serverId ?? "");
      if (found) return { id: found.uid, name: found.name, offline: found.offline };
    }
    return undefined;
  };
  const hasRights = (u: UnitBrief) => kindClasses(kinds.get(u.kind)).some((c) => rules.classes.has(c.class));
  const parentOf = (u: UnitBrief) => {
    const seen = new Set([u.uid]);
    for (let at = byId.get(u.parentId ?? ""); at && !seen.has(at.uid); at = byId.get(at.parentId ?? "")) {
      if (hasRights(at)) return at.uid;
      seen.add(at.uid);
    }
    return undefined;
  };
  const known = (list: string[]) => list.filter((c) => rules.classes.has(c));
  const system = units.flatMap((u): Target[] => {
    const classes = known(kindClasses(kinds.get(u.kind)).map((c) => c.class));
    if (!classes.length) return [];
    const folders = is(u, "vms.archive/1") ? [] : foldersOf(u);
    const short = typeof u.short === "number" || typeof u.short === "string" ? String(u.short) : "";
    const place = { folders, domain: u.domainId ?? null, server: serverOf(u), parent: parentOf(u) };
    return [{ id: u.uid, name: u.name, short, kind: u.kind, classes, ...place }];
  });
  const other = (id: string, name: string, cls: string, more: Partial<Target> = {}): Target[] =>
    rules.classes.has(cls) ? [{ id, name, kind: cls, classes: [cls], folders: [], domain: null, ...more }] : [];
  return [
    ...system,
    ...units
      .filter((u) => is(u, "vms.server/1"))
      .flatMap((u) =>
        other(`vw:${u.uid}`, extra.wall(u.name), "vw", { domain: u.domainId ?? null, server: serverOf(u) }),
      ),
    ...extra.plugins.flatMap(([code, name]) => other(`plug:${code}`, name, "plug")),
    ...extra.rules.flatMap((r) => other(`macro:${r.id}`, r.name, "macro", { start: r.start })),
  ];
}

/** Связь серверов: этот список обновляет поток событий, а перечень объектов — нет. */
function useLinks(): ReadonlyMap<string, boolean> | undefined {
  const { can } = useSystem();
  const { data } = useQuery({
    ...listQuery({ implements: "vms.server/1" }),
    staleTime: 60_000,
    enabled: can("listUnits"),
  });
  const down = data
    ?.filter((s) => s.status?.link === "offline")
    .map((s) => s.uid)
    .join();
  const all = data?.map((s) => s.uid).join();
  // Событие о сервере меняет и то, что здесь не нужно: объекты считаем заново, только когда сменилась связь
  return useMemo(() => {
    if (all === undefined) return undefined;
    const lost = new Set(down?.split(","));
    return new Map(all.split(",").map((uid) => [uid, lost.has(uid)]));
  }, [all, down]);
}
type Read = { units: UnitBrief[]; rules: RuleBrief[] };
function useTargetsOf(data: Read | undefined): readonly Target[] | undefined {
  const t = useT();
  const { kinds } = useSystem();
  const { world } = useAccess();
  const plugins = usePluginNames();
  const links = useLinks();
  const list = useMemo(
    () =>
      data &&
      targetsOf(data.units, kinds, world.rules, {
        plugins,
        rules: data.rules,
        folders: [...world.folders.keys()],
        wall: (name) => t("access.videoWall", { name }),
      }),
    [data, kinds, world.rules, world.folders, plugins, t],
  );
  return useMemo(
    () =>
      list?.map((x) => {
        const offline = links?.get(x.server?.id ?? "");
        return x.server && offline !== undefined && offline !== x.server.offline
          ? { ...x, server: { ...x.server, offline } }
          : x;
      }),
    [list, links],
  );
}
/** Все объекты прав — читается вся система; undefined — ещё читаются. */
export function useTargets(): readonly Target[] | undefined {
  return useTargetsOf(useQuery(unitsQuery(useSystem())).data);
}
function useExceptionsQuery() {
  const { server, state } = useAccess();
  const keys = useMemo(
    () => [...new Set([...server.roles, ...state.roles].flatMap((r) => Object.keys(r.objectAccess)))].sort(),
    [server, state],
  );
  return useQuery(exceptionsQuery(useSystem(), keys));
}
/** Объекты, на которые у ролей есть исключения. */
export function useExceptions(): readonly Target[] | undefined {
  return useTargetsOf(useExceptionsQuery().data);
}
/** Чтение для последствий — перечень и объекты исключений: ещё ждём его или оно не удалось. */
export function useImpactRead() {
  const all = useQuery(unitsQuery(useSystem()));
  const exceptions = useExceptionsQuery();
  const both = [all, exceptions];
  const failed = both.filter((q) => q.error && !q.data);
  return {
    // Объекты исключений на время чтения показывают прежние: по ним последствия ещё не те
    awaited: both.some((q) => q.isFetching && (!q.data || q.isPlaceholderData)),
    error: failed[0]?.error ?? null,
    retry: () => void Promise.all(failed.map((q) => q.refetch())),
  };
}
/** Объекты по их ключам: имена и место тех, что в черновик не входят. */
export function useTargetsByKey(keys: readonly string[]): readonly Target[] | undefined {
  return useTargetsOf(useQuery(exceptionsQuery(useSystem(), keys)).data);
}
/** Прочитан ли перечень: не весь (система больше предела чтения) или ошибка. */
export function useTargetsRead() {
  const { data, error, isFetching, refetch } = useQuery(unitsQuery(useSystem()));
  return { cut: data?.cut === true, error: data ? null : error, isFetching, refetch };
}
/** Объекты домена, выбранного в рельсе, и то, что вне доменов. */
export function useDomainTargets(): readonly Target[] | undefined {
  const all = useTargets();
  const domain = useDomainChoice();
  return useMemo(() => (domain ? all?.filter((x) => !x.domain || x.domain === domain) : all), [all, domain]);
}
