import { same } from "./draft";
import { addSteps, drafts, dropSteps, plannedSteps, useDrafts, type DraftStep } from "./drafts";

/** Шаг карточки над своим объектом, который правкой не записать: перенос, новый объект под ним. */
type OwnStep = Omit<DraftStep, "owner" | "op" | "step">;

/** Заменить шаги карточки этой операции. */
export function setOwnSteps(owner: string, op: string, steps: readonly OwnStep[]) {
  const was = drafts.getState().steps[owner] ?? [];
  const mine = was.filter((s) => s.op === op);
  // Тот же шаг остаётся там, где он есть: в плане или в своём блоке
  const kept = mine.filter((s) => steps.some((x) => isSame(x, s)));
  const fresh = steps.filter((x) => !mine.some((s) => isSame(x, s)));
  const gone = mine.filter((s) => !kept.includes(s));
  dropSteps(gone);
  const from = Math.max(-1, ...was.map((s) => s.step)) + 1;
  if (fresh.length)
    addSteps(
      owner,
      fresh.map((s, i) => ({ ...s, owner, op, step: from + i })),
      plannedSteps(gone),
    );
}
const isSame = (a: OwnStep, b: OwnStep) =>
  a.label === b.label && a.result === b.result && same(a.item, b.item) && !a.send && !b.send;

const NONE: readonly DraftStep[] = [];
export function useOwnSteps(owner: string, op: string): readonly DraftStep[] {
  return useDrafts((s) => s.steps[owner] ?? NONE).filter((s) => s.op === op);
}
