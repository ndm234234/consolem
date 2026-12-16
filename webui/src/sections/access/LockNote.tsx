import "./user.css";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unlockAccessUser } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNow } from "../../core/now";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { isForever, isLocked } from "./lock";
import { roleOf, type AccessState, type User } from "./model";
import { allRoleIds, isPast, roleEnd } from "./people";
import { useMoment } from "./useWords";

/** Роль «Администратор» действует. Сервер судит так и о выключенном пользователе. */
const holdsAdmin = (state: AccessState, user: User, today: string) =>
  allRoleIds(state, user).some((id) => !!roleOf(state, id)?.global.unr && !isPast(roleEnd(state, user, id), today));

/** Блокировка после неверных паролей. «Разблокировать» — команда серверу, а не изменение черновика. */
export function LockNote({ user }: { user: User }) {
  const t = useT();
  const moment = useMoment();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { can } = useSystem();
  const { server, today, admin, manager } = useAccess();
  const now = useNow();
  const unlock = useMutation({
    mutationFn: () => unlockAccessUser(user.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ACCESS });
      toast(t("access.lock.done", { login: user.login }));
    },
    onError: (e) => toast(problemText(e)),
  });
  if (!isLocked(user, now)) return null;
  const forever = isForever(user);
  const why = admin
    ? undefined
    : forever || holdsAdmin(server, user, today)
      ? t("access.lock.adminOnly")
      : manager
        ? undefined
        : t("access.lock.manager");
  return (
    <div className="nt err acc-locked">
      <span>
        {forever ? t("access.lock.forever") : t("access.lock.until", { when: moment(user.lockedUntil ?? "") })}
        {can("unlockAccessUser") && <small>{why ?? t("access.lock.now")}</small>}
      </span>
      {can("unlockAccessUser") && (
        <Button small busy={unlock.isPending} disabled={why !== undefined} title={why} onClick={() => unlock.mutate()}>
          {t("access.lock.unlock")}
        </Button>
      )}
    </div>
  );
}
