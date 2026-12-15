import { useT } from "../../../core/i18n/I18n";
import type { NewWorkKind } from "../../../core/nav/rulesPage";
import { Confirm } from "../../../ui/Confirm";
import { useRuleActions } from "../useRuleActions";
import { PROFILE, useUnitsOf } from "./objects";

interface Props {
  what: NewWorkKind;
  uid: string;
  onClose: () => void;
}
/** Удалить задание или сценарий без хода. Сценарий с ходом удаляют вместе с правилом: dialogs/DeleteDialog. */
export function DeleteUnitDialog({ what, uid, onClose }: Props) {
  const t = useT();
  const { deleteLater } = useRuleActions();
  const name = useUnitsOf(PROFILE[what]).units?.find((u) => u.uid === uid)?.name;
  if (name === undefined) return null;
  return (
    <Confirm
      title={t(what === "task" ? "work.deleteTask" : "work.deleteScenario", { n: 1 })}
      action={t("rules.deleteDo")}
      count={1}
      onConfirm={() => deleteLater([uid], `«${name}»`)}
      onClose={onClose}
    >
      <p>{t(what === "task" ? "work.deleteTaskText" : "work.deleteScenarioText", { name })}</p>
    </Confirm>
  );
}
