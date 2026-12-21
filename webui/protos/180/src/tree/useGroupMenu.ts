import { useQueryClient } from "@tanstack/react-query";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { keep } from "../core/kept";
import { useSystem } from "../core/kinds/SystemProvider";
import { groupPlace } from "../core/units/group";
import { archiveKinds, openNewArchive } from "../form/storage/newArchive/openNewArchive";
import type { MenuEntry } from "../ui/Menu";
import { chooseKind, useKindChoice } from "./detectors/kindChoice";
import { kindOfRow } from "./detectors/kindRows";
import { LIST, useListFolder, useListGo } from "./detectors/listFolder";
import { useAddDetectors } from "./detectors/useAddDetectors";
import { menuGroups, menuItem } from "./menuItems";
import { canAddServers, openAddServers } from "./servers/openAddServers";
import { isAllocated } from "./servers/useServerMove";
import { useOpened } from "./useOpened";
import { useServerList } from "./useSliceCounts";
import { useCollapseItem, useLinkItems } from "./useUnitMenu";
import { openTask } from "./unitTasks";

const plus = { icon: "plus" } as const;

/** Меню группы дерева: «Нераспределённые серверы», «Сетевые хранилища», вид детекторов. */
export function useGroupMenu() {
  const t = useT();
  const addDetectors = useAddDetectors();
  const listFolder = useListFolder()?.id ?? "";
  const goList = useListGo();
  const domain = useDomainChoice();
  const system = useSystem();
  const client = useQueryClient();
  const links = useLinkItems();
  const collapse = useCollapseItem();
  const servers = useServerList();
  const domains = useDomains().data;
  const chosen = useKindChoice();
  const opened = useOpened();

  const unallocated = (id: string, domainId: string): MenuEntry[] => {
    const n = servers?.filter((s) => s.domainId === domainId && !isAllocated(s)).length ?? 0;
    const all = n > 0 && system.can("createOperation");
    return menuGroups(
      [...links(id), ...collapse(id)],
      [
        ...(all
          ? [
              menuItem(
                "all",
                t("server.addAllTo", { n }),
                () => openTask({ do: "accept", domainId, at: Date.now() }),
                plus,
              ),
            ]
          : []),
        ...(canAddServers(system)
          ? [menuItem("servers", t("addto.serversMenu"), () => openAddServers(domainId), plus)]
          : []),
      ],
      [menuItem("refresh", t("server.refresh"), () => client.invalidateQueries({ queryKey: ["units"] }))],
    );
  };
  const detectors = (kind: string | null): MenuEntry[] => {
    const home = listFolder || domain || domains?.[0]?.uid;
    const open = () => {
      chooseKind(kind);
      keep(`${LIST}.page`, 1);
      goList(listFolder);
    };
    const here = chosen === kind && opened === home;
    const add = () => {
      chooseKind(kind);
      addDetectors.open(kind);
    };
    return menuGroups(here ? [] : [menuItem("open", t("tree.menu.open"), open, { main: true })], [
      menuItem("detectors", t("tree.menu.addDetectors"), add, plus),
    ]);
  };

  return (id: string): MenuEntry[] => {
    const kind = kindOfRow(id);
    if (kind !== undefined) return detectors(kind);
    const own = groupPlace(id);
    if (own) return own.group === "unalloc" ? unallocated(id, own.ownerId) : links(id);
    const host = id.startsWith("asnet:") ? domains?.find((d) => id.endsWith(d.uid)) : undefined;
    if (!host || !archiveKinds(system).length) return [];
    return [menuItem("archive", t("anew.button"), () => openNewArchive(system, host), plus)];
  };
}
