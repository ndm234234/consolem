import { draftRows } from "../core/draft/draft";
import { anySending, openDrafts, useDrafts } from "../core/draft/drafts";
import { planOfStep } from "./sectionPlans";
import { usePlanSteps } from "./usePlanSteps";
import { usePlanLines } from "./useRowText";

/** Что ещё не применено, кроме правок own: у других объектов и без объекта (политика входа). */
export function useOthers(own: readonly string[]) {
  const state = useDrafts((s) => s);
  const linesOf = usePlanLines();
  const all = openDrafts(state);
  const drafts = Object.values(all).filter((d) => !own.includes(d.base.uid));
  const planned = usePlanSteps(drafts);
  const steps = Object.values(state.steps)
    .flat()
    .filter((s) => !own.includes(s.owner) && planOfStep(s));
  const lines = drafts.flatMap((d) => linesOf(d.base, draftRows(d, state.accepted[d.base.uid])));
  return {
    units: drafts.map((d) => d.base),
    steps,
    n: lines.length + planned.length + steps.length,
    /** Чьи-то правки ещё применяют */
    busy: anySending(state.sending, [...Object.keys(all), ...steps.map((s) => s.owner)]),
  };
}
