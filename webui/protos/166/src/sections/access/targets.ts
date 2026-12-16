import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { UnitKind } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useDomainChoice } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { exceptionsQuery, unitsQuery, type UnitBrief } from "./data";
import { kindClasses, type Rules, type Target } from "./levels";
import { usePluginNames } from "./useWords";

interface Extra {
  plugins: readonly (readonly [string, string])[];
  rules: readonly { id: string; name: string }[];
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
  const known = (list: string[]) => list.filter((c) => rules.classes.has(c));
  const system = units.flatMap((u): Target[] => {
    const classes = known(kindClasses(kinds.get(u.kind)).map((c) => c.class));
    if (!classes.length) return [];
    const folders = is(u, "vms.archive/1") ? [] : foldersOf(u);
    const short = typeof u.short === "number" || typeof u.short === "string" ? String(u.short) : "";
    return [{ id: u.uid, name: u.name, short, kind: u.kind, classes, folders, domain: u.domainId ?? null }];
  });
  const other = (id: string, name: string, cls: string, domain: string | null = null): Target[] =>
    rules.classes.has(cls) ? [{ id, name, kind: cls, classes: [cls], folders: [], domain }] : [];
  return [
    ...system,
    ...units
      .filter((u) => is(u, "vms.server/1"))
      .flatMap((u) => other(`vw:${u.uid}`, extra.wall(u.name), "vw", u.domainId ?? null)),
    ...extra.plugins.flatMap(([code, name]) => other(`plug:${code}`, name, "plug")),
    ...extra.rules.flatMap((r) => other(`macro:${r.id}`, r.name, "macro")),
  ];
}

type Read = { units: UnitBrief[]; rules: { id: string; name: string }[] };
function useTargetsOf(data: Read | undefined): readonly Target[] | undefined {
  const t = useT();
  const { kinds } = useSystem();
  const { world } = useAccess();
  const plugins = usePluginNames();
  return useMemo(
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
}
/** Все объекты прав — читается вся система; undefined — ещё читаются. */
export function useTargets(): readonly Target[] | undefined {
  return useTargetsOf(useQuery(unitsQuery(useSystem())).data);
}
/** Объекты, на которые у ролей есть исключения. */
export function useExceptions(): readonly Target[] | undefined {
  const { server, state } = useAccess();
  const keys = useMemo(
    () => [...new Set([...server.roles, ...state.roles].flatMap((r) => Object.keys(r.objectAccess)))].sort(),
    [server, state],
  );
  return useTargetsOf(useQuery(exceptionsQuery(useSystem(), keys)).data);
}
/** Объекты домена, выбранного в рельсе, и то, что вне доменов. */
export function useDomainTargets(): readonly Target[] | undefined {
  const all = useTargets();
  const domain = useDomainChoice();
  return useMemo(() => (domain ? all?.filter((x) => !x.domain || x.domain === domain) : all), [all, domain]);
}
