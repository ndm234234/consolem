import { renewBlocks } from "./blocks";
import { samePath, type Draft } from "./draft";
import { cardUids, drafts, dropDraft, dropSteps, pageSteps } from "./drafts";

/** Очистить план карточки uid, без uid — всех объектов. Ответ — как вернуть. */
export function clearPlan(uid?: string): () => void {
  const was = drafts.getState();
  const own = uid === undefined ? Object.keys(was.drafts) : [uid, ...cardUids(was.drafts, uid)];
  dropSteps(uid === undefined ? Object.values(was.steps).flat() : pageSteps(was.steps, uid));
  for (const id of own) dropDraft(id);
  const left = drafts.getState();
  // Набранное в полях верно только для этого черновика: блоки рисуются заново
  renewBlocks();
  return () => {
    drafts.setState((s) => {
      const steps = { ...s.steps };
      for (const [owner, list] of Object.entries(was.steps)) {
        const gone = list.filter((x) => !left.steps[owner]?.includes(x));
        if (gone.length) steps[owner] = [...gone, ...(steps[owner] ?? [])];
      }
      const back = Object.entries(was.drafts)
        .filter(([id]) => !(id in left.drafts))
        .map(([id, draft]) => [id, merged(draft, s.drafts[id])] as const);
      return { steps, drafts: { ...s.drafts, ...Object.fromEntries(back) } };
    });
    renewBlocks();
  };
}
/** Что изменили после очистки, важнее возвращённого. */
const merged = (was: Draft, now: Draft | undefined): Draft =>
  now
    ? { ...was, edits: [...was.edits.filter((e) => !now.edits.some((x) => samePath(x.path, e.path))), ...now.edits] }
    : was;
