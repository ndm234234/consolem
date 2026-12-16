import { keep, useKept } from "../../../core/kept";

export type RunFilter = "all" | "now" | "wait";
/** Список запусков сценария: его поиск, отбор и страницу помнят до перезагрузки. */
export const runList = (scenario: string) => `runs:${scenario}`;
export const usePickedRun = (scenario: string) => useKept<string | null>(`${runList(scenario)}.run`, null);
export const useRunFilter = (scenario: string) => useKept<RunFilter>(`${runList(scenario)}.only`, "all");
/** Открыть этот запуск: отбор и поиск его не спрячут. */
export function showRun(scenario: string, run: string) {
  const list = runList(scenario);
  keep(`${list}.run`, run);
  keep(`${list}.only`, "all");
  keep(`${list}.q`, "");
  keep(`${list}.page`, 1);
}
