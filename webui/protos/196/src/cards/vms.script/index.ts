import type { ProfileCard } from "../../core/kinds/card";
import { textLines } from "./textLines";

// Карточка скрипта — в «Автоматизации» (sections/rules/scripts). Здесь — только слова плана
export const scriptCard: ProfileCard = {
  for: "vms.script/1",
  rulesPage: "script",
  tabs: () => [],
  Card: () => null,
  planLines: (_, rows, t) =>
    new Map(rows.filter((r) => r.path[1] === "body").map((r) => ["body", textLines(r.from, r.to, t)])),
};
