import { renewBlocks } from "./blocks";
import { sameAt, samePath, valueAt, withValue, type Accepted, type Draft, type Path } from "./draft";
import {
  cardUids,
  drafts,
  dropDraft,
  dropSteps,
  isTaken,
  openDrafts,
  pageSteps,
  withoutEdits,
  type DraftStep,
} from "./drafts";

/** Очистить план карточки uid, раздела (список владельцев правок) или, без uid, всех объектов. Принятое сервером остаётся: сбросом его не отменить.
 * Ответ — как вернуть. */
export function clearPlan(uid?: string | readonly string[]): () => void {
  const was = drafts.getState();
  const open = openDrafts(was);
  const own = uid === undefined ? Object.keys(open) : typeof uid === "string" ? [uid, ...cardUids(open, uid)] : uid;
  dropSteps(
    uid === undefined
      ? Object.values(was.steps).flat()
      : typeof uid === "string"
        ? pageSteps(was.steps, uid)
        : uid.flatMap((id) => was.steps[id] ?? []),
  );
  for (const id of own) dropDraft(id);
  const taken = own.flatMap((id) => {
    const draft = was.drafts[id];
    const left = draft && withoutEdits(draft, was.accepted[id], () => true);
    return left ? [[id, left] as const] : [];
  });
  drafts.setState((s) => ({ drafts: { ...s.drafts, ...Object.fromEntries(taken) } }));
  const left = drafts.getState();
  // Набранное в полях верно только для этого черновика: блоки рисуются заново
  renewBlocks();
  return () => {
    drafts.setState((s) => {
      const steps = { ...s.steps };
      for (const [owner, list] of Object.entries(was.steps)) {
        const now = steps[owner] ?? [];
        // Тот же шаг завели заново — прежний не нужен
        const gone = list.filter((x) => !left.steps[owner]?.includes(x) && !now.some((y) => sameStep(x, y)));
        if (gone.length) steps[owner] = [...gone, ...now];
      }
      const back = own.flatMap((id) => {
        const draft = was.drafts[id];
        // Принятое не убирали: его и не возвращаем, сервер мог его уже применить
        const gone = open[id]?.edits ?? [];
        const now = draft && merged({ ...draft, edits: gone }, s.drafts[id], was.accepted[id], s.accepted[id]);
        return now ? [[id, now] as const] : [];
      });
      return { steps, drafts: { ...s.drafts, ...Object.fromEntries(back) } };
    });
    renewBlocks();
  };
}
const sameStep = (a: DraftStep, b: DraftStep) => a.op === b.op && a.item.uid === b.item.uid && a.label === b.label;
/** Убранные правки поверх того, что есть сейчас. Что изменили после очистки, важнее возвращённого. */
function merged(
  gone: Draft,
  now: Draft | undefined,
  before: readonly Accepted[] = [],
  accepted: readonly Accepted[] = [],
): Draft | null {
  const at = (path: Path) => now?.edits.find((e) => samePath(e.path, path) && !isTaken(accepted, e));
  const back = gone.edits.filter((e) => !at(e.path));
  // Спор с чужой правкой виден против того, с чего правку начали
  const started = now
    ? back.reduce((u, { path }) => withValue(u, path, valueAt(gone.base, path)), now.base)
    : gone.base;
  // Пока правок не было, сервер применил принятое: теперь они против него
  const base = before
    .filter((a) => !accepted.some((x) => samePath(x.path, a.path)) && sameAt(a.path, valueAt(started, a.path), a.from))
    .reduce((u, a) => withValue(u, a.path, a.to), started);
  const edits = [
    ...back.filter(
      (e) => !sameAt(e.path, e.value, valueAt(base, e.path)) || accepted.some((a) => samePath(a.path, e.path)),
    ),
    ...(now?.edits.filter((e) => !back.some((x) => samePath(x.path, e.path))) ?? []),
  ];
  return edits.length ? { ...gone, base, edits } : null;
}
