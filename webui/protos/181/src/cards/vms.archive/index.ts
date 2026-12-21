import type { ProfileCard } from "../../core/kinds/card";
import { lazyPart } from "../../ui/lazyPart";
import { hasProfile } from "../../core/kinds/system";
import { archiveSpec } from "../../form/storage/archive";

export const archiveCard: ProfileCard = {
  for: "vms.archive/1",
  tabs: (unit, system) => {
    const { recordModes } = archiveSpec(system, unit.kind);
    const edges = hasProfile(system.kinds, "vms.edge/1") && recordModes.includes("replica");
    const list = [
      { id: "cams", label: "arc.tab.cams", on: recordModes.length > 0 },
      { id: "edge", label: "edge.list", on: edges },
      { id: "arch", label: "arc.tab.arch", on: true },
    ] as const;
    return list.filter((x) => x.on);
  },
  planNames: { retentionDays: "arc.days" },
  Card: lazyPart(async () => (await import("./ArchiveCard")).ArchiveCard),
};
