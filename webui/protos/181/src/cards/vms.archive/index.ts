import type { ProfileCard } from "../../core/kinds/card";
import { lazyPart } from "../../ui/lazyPart";
import { hasProfile } from "../../core/kinds/system";
import { archiveSpec } from "../../form/storage/archive";
import { colorOf, paletteName } from "../../form/storage/colors";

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
  // Цвет в плане — словом, как в палитре, а не кодом
  planWords: {
    color: (value, t) => {
      const color = colorOf(value);
      const name = color && paletteName(color);
      return name ? t(name) : color ? t("arc.color.custom", { color }) : t("arc.color.none");
    },
  },
  Card: lazyPart(async () => (await import("./ArchiveCard")).ArchiveCard),
};
