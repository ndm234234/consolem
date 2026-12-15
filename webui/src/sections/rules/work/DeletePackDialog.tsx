import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { useRuleActions } from "../useRuleActions";
import { usePacks } from "./packages";

/** Удалить пакет одной версии. */
export function DeletePackDialog({ uid, onClose }: { uid: string; onClose: () => void }) {
  const t = useT();
  const { deleteLater } = useRuleActions();
  const name = usePacks()?.packs?.find((p) => p.unit.uid === uid)?.name;
  if (name === undefined) return null;
  return (
    <Confirm
      title={t("work.pack.delete")}
      action={t("rules.deleteDo")}
      count={1}
      onConfirm={() => deleteLater([uid], `«${name}»`)}
      onClose={onClose}
    >
      <p>{t("work.pack.deleteText", { name })}</p>
    </Confirm>
  );
}
