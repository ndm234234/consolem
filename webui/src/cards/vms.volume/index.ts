import type { ProfileCard } from "../../core/kinds/card";
import { lazyPart } from "../../ui/lazyPart";
import { SizeValue } from "../../form/storage/SizeField";

export const volumeCard: ProfileCard = {
  for: "vms.volume/1",
  tabs: () => [{ id: "gen", label: "vol.tab" }],
  Card: lazyPart(async () => (await import("./VolumeCard")).VolumeCard),
  planValues: { sizeBytes: SizeValue },
  planBlock: async (...asked) => (await import("../../form/storage/moveBlock")).moveBlock(...asked),
  PlanNote: lazyPart(async () => (await import("./MoveNote")).MoveNote),
};
