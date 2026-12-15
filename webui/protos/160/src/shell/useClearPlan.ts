import { renewBlocks } from "../core/draft/blocks";
import { cardUids, drafts, dropDraft, dropSteps, pageSteps } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { hush } from "../core/ops/queue";
import { toast } from "../ui/toasts";

/** Очистить план карточки uid, без uid — всех объектов. Вернуть можно сразу, в уведомлении. */
export function useClearPlan() {
  const t = useT();
  return (uid: string | undefined, text: string) => {
    const was = drafts.getState();
    const own = uid === undefined ? Object.keys(was.drafts) : cardUids(was.drafts, uid);
    dropSteps(uid === undefined ? Object.values(was.steps).flat() : pageSteps(was.steps, uid));
    for (const id of uid === undefined ? own : [uid, ...own]) dropDraft(id);
    if (uid !== undefined) hush(uid);
    const left = drafts.getState();
    // Набранное в полях верно только для этого черновика: блоки рисуются заново
    renewBlocks();
    const restore = () => {
      drafts.setState((s) => {
        const steps = { ...s.steps };
        for (const [owner, list] of Object.entries(was.steps)) {
          const gone = list.filter((x) => !left.steps[owner]?.includes(x));
          if (gone.length) steps[owner] = [...gone, ...(steps[owner] ?? [])];
        }
        // Что изменили после очистки, остаётся
        const back = Object.entries(was.drafts).filter(([id]) => !(id in left.drafts));
        return { steps, drafts: { ...Object.fromEntries(back), ...s.drafts } };
      });
      renewBlocks();
    };
    toast(text, { label: t("add.restore"), run: restore });
  };
}
