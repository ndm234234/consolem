import type { AssistPlanItem } from "../core/api/gen/contract.schemas";
import { NO_CHANGE } from "../tree/bulk/plan";
import { RECORD } from "../tree/bulk/fields";
import { bulk, changeCount, useBulk } from "../tree/bulk/draft";
import { clearSelection, selection, showSelection } from "../tree/selection";
import { hasOwnEdits, sharedValues, undraftPlan } from "./planEdits";

export function planToSelection(items: readonly AssistPlanItem[], values: Record<string, unknown>) {
  const ids = new Set(items.map((i) => i.uid));
  selection.setState({ ids, checking: true });
  // Этот план уже здесь: правки человека остаются
  if (bulk.getState().planned?.by !== items)
    bulk.setState({
      change: { ...NO_CHANGE, values },
      scope: {},
      tab: RECORD.some((name) => name in values) ? "arch" : "gen",
      planned: { by: items, values, n: ids.size },
      done: null,
    });
  showSelection();
}
export const useInSelection = (items: readonly AssistPlanItem[]) => useBulk((s) => s.planned?.by === items);
/** План применили из карточки выборки. */
export const useSentFromSelection = (items: readonly AssistPlanItem[]) => useBulk((s) => s.done === items);

export function takePlanAway(items: readonly AssistPlanItem[]) {
  if (bulk.getState().planned?.by === items) clearSelection();
  undraftPlan(items);
}
/** Там, куда ляжет план, человек уже что-то изменил. */
export function isTaken(items: readonly AssistPlanItem[]): boolean {
  const { planned, change } = bulk.getState();
  return sharedValues(items) ? !planned && changeCount(change) > 0 : hasOwnEdits(items);
}
