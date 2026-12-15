import { addSteps, drafts, dropSteps, useDrafts, type DraftStep } from "./drafts";

/** Шаг карточки над своим объектом, который правкой не записать: перенос, новый объект под ним. */
type OwnStep = Omit<DraftStep, "owner" | "op" | "step">;

/** Заменить шаги карточки этой операции. */
export function setOwnSteps(owner: string, op: string, steps: readonly OwnStep[]) {
  const was = drafts.getState().steps[owner] ?? [];
  dropSteps(was.filter((s) => s.op === op));
  const from = Math.max(-1, ...was.map((s) => s.step)) + 1;
  if (steps.length)
    addSteps(
      owner,
      steps.map((s, i) => ({ ...s, owner, op, step: from + i })),
    );
}

const NONE: readonly DraftStep[] = [];
export function useOwnSteps(owner: string, op: string): readonly DraftStep[] {
  return useDrafts((s) => s.steps[owner] ?? NONE).filter((s) => s.op === op);
}
