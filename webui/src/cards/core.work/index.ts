import type { ProfileCard } from "../../core/kinds/card";
import { limitText } from "../../form/work/launch";

// Карточка задания — в «Автоматизации» (sections/rules/work). Здесь — только слова плана;
// в «Оборудовании» объект показывает форма по схеме
export const workCards: readonly ProfileCard[] = [
  {
    for: "core.step/1",
    rulesPage: "task",
    tabs: () => [],
    Card: () => null,
    planNames: { timeoutSec: "work.timeout" },
    planWords: { timeoutSec: limitText },
  },
];
