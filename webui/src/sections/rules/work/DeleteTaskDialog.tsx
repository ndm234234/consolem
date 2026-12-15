import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { useRuleActions } from "../useRuleActions";
import { useTaskUnits } from "./objects";

/** Удалить задание. */
export function DeleteTaskDialog({ uid, onClose }: { uid: string; onClose: () => void }) {
  const t = useT();
  const { deleteLater } = useRuleActions();
  const name = useTaskUnits().units?.find((u) => u.uid === uid)?.name;
  if (name === undefined) return null;
  return (
    <Confirm
      title={t("work.deleteTask")}
      action={t("rules.deleteDo")}
      count={1}
      onConfirm={() => deleteLater([uid], `«${name}»`)}
      onClose={onClose}
    >
      <p>{t("work.deleteTaskText", { name })}</p>
    </Confirm>
  );
}
