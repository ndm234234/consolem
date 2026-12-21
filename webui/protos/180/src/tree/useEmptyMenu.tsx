import { useQueryClient } from "@tanstack/react-query";
import { createUnits } from "../core/api/gen/contract";
import type { UnitCreate } from "../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { hasAbility, isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { usePlacePages } from "../core/variant";
import { useOpenDetectorWizard } from "../form/detectors/wizard/draft";
import type { IconName } from "../ui/Icon";
import type { MenuEntry } from "../ui/Menu";
import { toast } from "../ui/toasts";
import { MenuLabel } from "./bulk/MenuLabel";
import { archiveKinds, openNewArchive } from "../form/storage/newArchive/openNewArchive";
import { useServersReason } from "../core/licenses/useServersReason";
import { useNewFolder } from "./useNewFolder";
import { canAddServers, openAddServers } from "./servers/openAddServers";

const PLUS: IconName = "plus";

/** Меню пустого места дерева: что здесь создают. */
export function useEmptyMenu(slice: string): MenuEntry[] {
  const t = useT();
  const openDetectorWizard = useOpenDetectorWizard();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const newFolder = useNewFolder();
  const pages = usePlacePages();
  const serversReason = useServersReason();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const chosen = useDomainChoice();
  const domains = useDomains().data ?? [];
  const domain = domains.find((d) => d.uid === chosen) ?? (domains.length === 1 ? domains[0] : undefined);
  const kindOf = (profile: string) =>
    system.can("createUnits")
      ? [...system.kinds.keys()].find((k) => isOf(system, k, profile) && hasAbility(system, k, "create"))
      : undefined;
  const folder = kindOf("core.folder/1");
  const domainKind = kindOf("core.domain/1");

  const freeName = (base: string, from: number): string => {
    const name = `${base} ${from}`;
    return domains.some((d) => d.name === name) ? freeName(base, from + 1) : name;
  };
  const create = async (item: UnitCreate) => {
    try {
      const { done, failed } = await createUnits({ items: [item] });
      if (failed[0]) toast(problemText(failed[0]));
      void client.invalidateQueries({ queryKey: ["tree"] });
      void client.invalidateQueries({ queryKey: ["units"] });
      const uid = done[0]?.units[0]?.uid;
      if (uid) go({ ...place, app: "hw", node: uid, tab: "gen" });
    } catch (e) {
      toast(problemText(e));
    }
  };
  const item = (id: string, label: string, onPick: () => void) => ({
    id,
    onPick,
    label: <MenuLabel icon={PLUS}>{label}</MenuLabel>,
  });
  // Действию нужен домен на экране
  const open = (uid: string) => {
    if (place.node !== uid) go({ ...place, app: "hw", node: uid, tab: "gen" });
  };
  const addFolder =
    domain && folder
      ? [
          item("folder", t("tree.empty.folder"), () => {
            open(domain.uid);
            void newFolder(null, domain.uid);
          }),
        ]
      : [];
  if (slice === "det")
    return [
      item("detectors", t("tree.menu.addDetectors"), () => openDetectorWizard(null)),
      ...(pages ? addFolder : []),
    ];
  if (slice === "arch") {
    const host = domain ?? domains[0];
    if (!host || !archiveKinds(system).length) return [];
    return [item("archive", t("anew.button"), () => openNewArchive(system, host))];
  }
  const noServers = domain && serversReason(domain.uid);
  return [
    ...(domain && canAddServers(system)
      ? [
          {
            ...item("servers", t("tree.empty.servers"), () => {
              open(domain.uid);
              openAddServers(domain.uid);
            }),
            ...(noServers && { disabled: true, hint: noServers }),
          },
        ]
      : []),
    ...addFolder,
    ...(domainKind && (slice === "all" || slice === "srv")
      ? [
          item("domain", t("tree.empty.domain"), () => {
            const name = freeName(t("tree.empty.domainName"), domains.length + 1);
            void create({ kind: domainKind, name, properties: {} });
          }),
        ]
      : []),
  ];
}
