import { shown } from "../../core/draft/draft";
import type { ProfileCard } from "../../core/kinds/card";
import { launchFields, launchLines, limitText } from "../../form/work/launch";

// Карточки сценария и задания — в «Автоматизации» (sections/rules/work). Здесь — только слова плана;
// в «Оборудовании» объект показывает форма по схеме
export const workCards: readonly ProfileCard[] = [
  {
    for: "core.task/1",
    rulesPage: "scenario",
    tabs: () => [],
    Card: () => null,
    // Список без значений сервер принял бы, а выбрать в нём нечего
    planBlock: (draft) =>
      Promise.resolve(
        launchFields(shown(draft.base, draft, ["properties", "paramsSchema"])).some(
          (f) => f.type === "choice" && !f.options.length,
        )
          ? "work.launch.noOptionsAny"
          : null,
      ),
    planLines: (_, rows, t) =>
      new Map(
        rows
          .filter((r) => r.path.length === 2 && r.path[1] === "paramsSchema")
          .map((r) => ["paramsSchema", launchLines(r.from, r.to, t)]),
      ),
  },
  {
    for: "core.step/1",
    rulesPage: "task",
    tabs: () => [],
    Card: () => null,
    planNames: { timeoutSec: "work.timeout" },
    planWords: { timeoutSec: limitText },
  },
];
