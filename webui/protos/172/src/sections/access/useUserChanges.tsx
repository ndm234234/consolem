import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { BulkAssign, BulkDrop, BulkExpires, BulkMove, BulkTerm } from "./BulkDialogs";
import { DeleteUsers } from "./Delete";
import { patchUsers } from "./edits";
import { useDropRoles } from "./useDropRoles";

export type UserChange = "assign" | "drop" | "move" | "term" | "expires" | "off" | "delete";
/** Что сделать с пользователями: окна и включение — одни у панели выбранных и у меню пользователя. */
export function useUserChanges(ids: readonly string[]): {
  ask: (what: UserChange) => void;
  turnOn: () => void;
  windows: ReactNode;
} {
  const t = useT();
  const { state, change } = useAccess();
  const [open, setOpen] = useState<UserChange | null>(null);
  const { drop, window: lastRole } = useDropRoles();
  const close = () => setOpen(null);
  const turn = (enabled: boolean) => {
    if (change(patchUsers(ids, () => ({ enabled }))))
      toast(t(enabled ? "access.turnedOn" : "access.turnedOff", { n: ids.length }));
  };
  const windows = (
    <>
      {open === "assign" && <BulkAssign ids={ids} onClose={close} />}
      {open === "drop" && <BulkDrop ids={ids} drop={drop} onClose={close} />}
      {open === "move" && <BulkMove ids={ids} onClose={close} />}
      {lastRole}
      {open === "term" && <BulkTerm ids={ids} onClose={close} />}
      {open === "expires" && <BulkExpires ids={ids} onClose={close} />}
      {open === "delete" && <DeleteUsers users={state.users.filter((u) => ids.includes(u.id))} onClose={close} />}
      {open === "off" && (
        <Confirm
          title={t("access.turnOffAsk", { n: ids.length })}
          action={t("access.turnOff")}
          onClose={close}
          onConfirm={() => turn(false)}
        >
          {t("access.turnOffNote")}
        </Confirm>
      )}
    </>
  );
  return { ask: setOpen, turnOn: () => turn(true), windows };
}
