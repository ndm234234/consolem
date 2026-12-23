import { record, step, type Moment } from "./history";
import { useUndoKeys } from "./schedule/useScheduleDraft";
import { openDialogs } from "../../ui/Dialog";
import { useView, view } from "./view";

/**
 * Шаги назад и вперёд у правки правила. put показывает правку; note — запомнить, какой она была до новой.
 * isOn — ход правят, и он на экране: иначе Ctrl+Z менял бы то, чего не видно.
 */
export function useSteps(option: string, now: Moment, put: (moment: Moment) => void, isOn = true) {
  const history = useView((s) => (s.history?.option === option ? s.history : null));
  const go = (by: "undo" | "redo") => () => {
    const next = history && step(history, now, by);
    if (!next) return;
    put(next.moment);
    view.setState({ history: next.history });
  };
  const undo = history?.past.length ? go("undo") : null;
  const redo = history?.future.length ? go("redo") : null;
  useUndoKeys({ undo, redo }, () => isOn && openDialogs.getState().count === 0);
  const note = (next: Moment) =>
    view.setState((s) => ({ history: record(s.history, option, now, next, performance.now()) }));
  return { undo, redo, note };
}
