import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { needsPassword } from "./dropRoles";
import { assignNew } from "./assignNew";
import type { AccessRole } from "./model";
import { PickUsersDialog } from "./PickUsers";
import { useWords } from "./useWords";
import { someOf } from "./words";

/** «Назначить пользователей…» одной или нескольким ролям. off — почему нельзя: своя роль или роль с полными правами, если вошёл не администратор. */
export function useAssignPeople(roles: readonly AccessRole[]): {
  label: string;
  off: string | undefined;
  start: () => void;
  window: ReactNode;
} {
  const t = useT();
  const words = useWords();
  const { state, myId, admin, isMine, change } = useAccess();
  const [open, setOpen] = useState(false);
  const ids = roles.map((r) => r.id);
  const one = roles.length === 1 ? roles[0] : undefined;
  const off = roles.some((r) => isMine(r.id))
    ? t("lists.assign.mine")
    : !admin && roles.some((r) => r.global.unr)
      ? t("lists.assign.admin")
      : undefined;
  return {
    label: t("lists.assign"),
    off,
    start: () => setOpen(true),
    window: open && off === undefined && roles.length > 0 && (
      <PickUsersDialog
        title={
          one
            ? t("access.addToRole", { name: one.name })
            : t("lists.assign.title", {
                list: someOf(
                  roles.map((r) => t("access.role.schedule.named", { name: r.name })),
                  words,
                ),
              })
        }
        pool={state.users.filter((u) => u.id !== myId && ids.some((id) => !u.roleIds.includes(id)))}
        empty={t(one ? "access.allInRole" : "lists.assign.allIn")}
        term
        note={!one && t("lists.assign.note")}
        onClose={() => setOpen(false)}
        onDone={(people, until) => {
          const ok = change(assignNew(people, ids, until));
          if (ok)
            toast(
              needsPassword(state, people, ids)
                ? t("access.password.notAdmin")
                : one
                  ? t("access.roleGiven", { name: one.name, n: people.length })
                  : t("access.give.done", { roles: ids.length, n: people.length }),
            );
          return ok;
        }}
      />
    ),
  };
}
