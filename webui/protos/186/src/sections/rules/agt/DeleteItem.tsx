import type { ReactNode } from "react";
import { scheduleDelete } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";

interface Props {
  title: string;
  item: { uid: string; name: string };
  onDelete: (uid: string, name: string) => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}
/** Удалить один объект: число в поле, потом отсчёт с «Отменить». */
export function DeleteItem({ title, item: { uid, name }, onDelete, onClose, children }: Props) {
  const t = useT();
  return (
    <Confirm
      title={title}
      action={t("rules.deleteDo")}
      count={1}
      onConfirm={() => scheduleDelete([uid], `«${name}»`, () => void onDelete(uid, name))}
      onClose={onClose}
    >
      <p>{children}</p>
    </Confirm>
  );
}
