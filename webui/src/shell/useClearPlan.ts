import { clearPlan } from "../core/draft/clear";
import { useT } from "../core/i18n/I18n";
import { hush } from "../core/ops/queue";
import { toast } from "../ui/toasts";

/** Очистить план карточки uid, раздела (список владельцев) или, без uid, всех объектов. Вернуть можно сразу, в уведомлении. */
export function useClearPlan() {
  const t = useT();
  return (uid: string | readonly string[] | undefined, text: string) => {
    const restore = clearPlan(uid);
    for (const id of [uid ?? []].flat()) hush(id);
    toast(text, { label: t("add.restore"), run: restore });
  };
}
