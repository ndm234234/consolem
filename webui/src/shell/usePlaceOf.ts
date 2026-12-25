import { useQuery } from "@tanstack/react-query";
import { getTreePaths } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNames } from "../form/RefField";
import { useFolderPlan } from "../tree/folderMoves";

/** Где лежит объект, словами: путь папок; у хранилища — его сервер или домен. */
export function usePlaceOf(units: readonly Unit[]): (unit: Unit) => string {
  const t = useT();
  const system = useSystem();
  const domains = useDomains().data ?? [];
  const is = (u: Unit, profile: string) => isOf(system, u.kind, profile);
  const isStorage = (u: Unit) => is(u, "vms.archive/1") || is(u, "vms.volume/1");
  const names = useNames([...new Set(units.flatMap((u) => (isStorage(u) && u.parentId) || []))]);
  const layout = system.layouts[0]?.id ?? "";
  const ids = units.filter((u) => !isStorage(u)).map((u) => u.uid);
  const paths = useQuery({
    queryKey: ["path", layout, "list", ids.join(",")],
    enabled: ids.length > 0 && layout !== "" && system.can("getTreePaths"),
    staleTime: 60_000,
    queryFn: () => getTreePaths({ layout, ids: ids.join(",") }),
  }).data?.items;
  const plan = useFolderPlan();
  return (u) => {
    if (is(u, "core.domain/1") || is(u, "vms.server/1")) return t("search.infra");
    if (isStorage(u)) {
      const domain = domains.find((d) => d.uid === (u.parentId ?? u.domainId));
      return domain ? t("search.network", { domain: domain.name }) : (names.get(u.parentId ?? "") ?? "");
    }
    const served = paths?.find((p) => p.id === u.uid)?.chains ?? [];
    const chains = plan ? served.map(plan.rechain) : served;
    const home = u.folders?.[0];
    const chain = chains.find((c) => c.some((s) => s.id === home)) ?? chains[0] ?? [];
    const above = chain.filter((s) => s.id !== u.uid);
    if (is(u, "core.folder/1")) return [...above.map((s) => s.name), u.name].join(" / ");
    const folders = above.filter((s) => isOf(system, s.kind, "core.folder/1"));
    return folders.map((s) => s.name).join(" / ") || t("search.noFolder");
  };
}
