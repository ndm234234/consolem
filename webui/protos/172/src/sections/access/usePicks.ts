import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { useKeepReason } from "./Delete";
import { useSelection } from "./Picks";
import type { PickKind } from "./pickStore";

/** Выбранные роли или пользователи — одни на дерево и списки. Вместе два вида не выбирают. */
export function usePicks() {
  const t = useT();
  const { state, myId } = useAccess();
  const reasonOf = useKeepReason();
  const roles = useSelection(
    state.roles.filter((r) => reasonOf(r) === null),
    undefined,
    "role",
  );
  const users = useSelection(
    state.users.filter((u) => u.id !== myId),
    myId,
    "user",
  );
  const kind: PickKind | null = roles.ids.size ? "role" : users.ids.size ? "user" : null;
  return {
    roles,
    users,
    kind,
    /** Почему роль не выбрать */
    offRole: (id: string) => {
      if (kind === "user") return t("lists.pick.usersFirst");
      const role = state.roles.find((r) => r.id === id);
      return (role && reasonOf(role)) ?? undefined;
    },
    /** Почему пользователя не выбрать */
    offUser: (id: string) =>
      kind === "role" ? t("lists.pick.rolesFirst") : id === myId ? t("access.notYourself") : undefined,
  };
}
export type Picks = ReturnType<typeof usePicks>;
