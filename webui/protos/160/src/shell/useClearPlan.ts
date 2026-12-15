import { clearPlan } from "../core/draft/clear";
import { useT } from "../core/i18n/I18n";
import { hush } from "../core/ops/queue";
import { toast } from "../ui/toasts";

/** Очистить план карточки uid, без uid — всех объектов. Вернуть можно сразу, в уведомлении. */
export function useClearPlan() {
  const t = useT();
  return (uid: string | undefined, text: string) => {
    const restore = clearPlan(uid);
    if (uid !== undefined) hush(uid);
    toast(text, { label: t("add.restore"), run: restore });
  };
}
