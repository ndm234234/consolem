import type { ProfileCard } from "../../core/kinds/card";
import { PLUGIN } from "../../core/kinds/plugin";
import { PlanNote } from "./PlanNote";

/** Плагин сервера показывает форма по схеме. Здесь — только слова плана. */
export const pluginCard: ProfileCard = {
  for: PLUGIN,
  tabs: () => [],
  Card: () => null,
  planYesNo: true,
  PlanNote,
};
