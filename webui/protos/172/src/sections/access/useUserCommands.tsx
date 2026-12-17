import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MenuEntry } from "../../ui/Menu";
import { useAccess } from "./AccessProvider";
import { holdersOf } from "./dropRoles";
import type { User } from "./model";
import { useStartCopy } from "./useStartCopy";
import { useUserChanges, type UserChange } from "./useUserChanges";

/** Меню пользователя: копия, роли, включение. Себе роли и состояние не меняют. */
export function useUserCommands(user: User): { items: MenuEntry[]; windows: ReactNode } {
  const t = useT();
  const { state, myId } = useAccess();
  const { ask, turnOn, windows } = useUserChanges([user.id]);
  const copy = useStartCopy();
  const mine = user.id === myId ? t("access.notYourself") : undefined;
  // Роль от группы снимают у группы, а «Администратора» у встроенного пользователя не снимают совсем
  const held = holdersOf(state, [user.id], user.roleIds).length > 0;
  const noRoles = held ? undefined : t(user.roleIds.length ? "access.builtin.keepRole" : "lists.cmd.noOwnRoles");
  const entry = (id: UserChange, label: string, why: string | undefined): MenuEntry => ({
    id,
    label,
    disabled: why !== undefined,
    title: why,
    onPick: () => ask(id),
  });
  return {
    items: [
      { id: "copy", label: t("access.role.copy"), onPick: () => copy(user) },
      { id: "copyGap", gap: true },
      entry("assign", t("lists.cmd.assign"), mine),
      entry("drop", t("lists.cmd.drop"), mine ?? noRoles),
      entry("move", t("access.move.menu"), mine ?? noRoles),
      { id: "rolesGap", gap: true },
      user.enabled
        ? entry("off", t("access.turnOff"), mine)
        : { id: "on", label: t("access.turnOn"), disabled: mine !== undefined, title: mine, onPick: turnOn },
      { id: "stateGap", gap: true },
    ],
    windows,
  };
}
