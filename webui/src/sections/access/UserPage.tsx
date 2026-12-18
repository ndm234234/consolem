import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { adminsOf } from "../../form/twoFactor/admins";
import { commandsFor, useTwoFactorRights } from "../../form/twoFactor/queries";
import { TwoFactorWindow } from "../../form/twoFactor/TwoFactorWindow";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { useAccess } from "./AccessProvider";
import { DeleteUser } from "./Delete";
import { EffectiveAccess } from "./EffectiveAccess";
import { History } from "./History";
import { editedUsers } from "./changes";
import { catalogOf, roleOf, userOf, type User } from "./model";
import { activeRoles } from "./people";
import { Page } from "./Page";
import { PasswordDialog } from "./Password";
import { UserAccount } from "./UserAccount";
import { useGo } from "./useGo";
import { useLinkActions } from "./useLinkActions";
import { useStartCopy } from "./useStartCopy";
import { UserKeys } from "./UserKeys";
import { UserState } from "./UserParts";
import { useAgo } from "./useWords";

export function UserPage({ user }: { user: User }) {
  const t = useT();
  const go = useGo();
  const ago = useAgo();
  const { can } = useSystem();
  const { state, server, myId } = useAccess();
  const was = userOf(server, user.id);
  const at = useNav((s) => s.place.tab);
  const tabs = [
    {
      id: "account",
      label: (
        <>
          {t("access.account")} {editedUsers(server, state).has(user.id) && <span className="acc-mod">●</span>}
        </>
      ),
    },
    { id: "access", label: t("access.effective") },
    // У пользователя из черновика ключей ещё нет
    ...(can("listAccessKeys") && was ? [{ id: "keys", label: t("access.keys") }] : []),
    ...(can("listAccessHistory") ? [{ id: "history", label: t("access.history") }] : []),
  ];
  const own = (text: string, title?: string) => (
    <>
      {" "}
      <span className="acc-own" title={title}>
        {text}
      </span>
    </>
  );
  const tab = tabs.find((x) => x.id === at)?.id ?? "account";
  return (
    <Page
      crumbs={[
        ["", t("rail.access")],
        ["users", t("access.users")],
      ]}
      icon={<Icon name="id-card" size={22} />}
      title={
        <>
          {user.login}
          {user.id === myId && own(t("access.you"))}
          {user.catalogId &&
            own("LDAP", t("access.ldapAccount", { name: catalogOf(state, user.catalogId)?.name ?? user.catalogId }))}
          {user.builtin && own(t("access.builtin.mark"))}
          {!was && own(t("access.inDraft"))} <UserState user={user} />
        </>
      }
      sub={[user.name, user.email, t("access.lastLoginAt", { when: ago(user.lastLoginDate) })]
        .filter(Boolean)
        .join(" · ")}
      tabs={tabs}
      tab={tab}
      onTab={(id) => go(`user:${user.id}`, id, false)}
      actions={can("applyAccess") && <UserActions user={user} />}
    >
      {tab === "account" && <UserAccount user={user} />}
      {tab === "access" && <EffectiveAccess user={user} />}
      {tab === "keys" && <UserKeys user={user} />}
      {tab === "history" && can("listAccessHistory") && <History about={{ userId: user.id }} />}
    </Page>
  );
}

type Open = "password" | "delete" | "on" | "off" | null;
/** «Действия» пользователя и их окна. */
export function useUserActions(user: User) {
  const t = useT();
  const { state, server, myId, today, admin } = useAccess();
  const { ready } = useTwoFactorRights();
  // 2FA действует сразу, мимо черновика: у пользователя из черновика его ещё нет
  const saved = userOf(server, user.id);
  const adminOnly = !!saved && !admin && adminsOf(server, today)(saved);
  // Свой пароль: запрет действует по ролям на сервере. Администратора запреты не касаются
  const me = user.id === myId ? userOf(server, myId) : undefined;
  const mine = me ? activeRoles(server, me, today) : [];
  const ban = mine.some((r) => r.global.unr) ? undefined : mine.find((r) => r.global.restr["noPwdChange"]);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const link = useLinkActions(user);
  const items: MenuEntry[] = [
    {
      id: "password",
      label: user.catalogId
        ? t("access.password.ldap")
        : t(user.hasPassword || user.password ? "access.password.change" : "access.password.set"),
      disabled: !!user.catalogId || !!ban,
      title: user.catalogId
        ? t("access.password.ldapTip")
        : ban && t("access.password.banned", { name: roleOf(state, ban.id)?.name ?? ban.name }),
      onPick: () => setOpen("password"),
    },
    ...(ready && saved ? commandsFor(saved.twoFactorEnabled) : []).map((what) => ({
      id: `twoFactor.${what}`,
      label: t(`twoFactor.menu.${what}`),
      disabled: adminOnly,
      title: adminOnly ? t("twoFactor.adminOnly") : undefined,
      onPick: () => setOpen(what),
    })),
    ...link.menu,
    { id: "gap", gap: true },
    {
      id: "delete",
      label: t("access.deleteUser"),
      danger: true,
      disabled: user.id === myId || !!user.builtin,
      title: user.builtin ? t("access.builtin.keepUser") : undefined,
      onPick: () => setOpen("delete"),
    },
  ];
  const windows = (
    <>
      {open === "password" && <PasswordDialog user={user} onClose={close} />}
      {(open === "on" || open === "off") && saved && <TwoFactorWindow what={open} user={saved} onClose={close} />}
      {link.windows}
      {open === "delete" && <DeleteUser user={user} onClose={close} />}
    </>
  );
  return { items, windows };
}
function UserActions({ user }: { user: User }) {
  const t = useT();
  const { items, windows } = useUserActions(user);
  const copy = useStartCopy();
  // Роли и состояние меняют на самой странице, поэтому из команд меню здесь только копия
  const menu: MenuEntry[] = [
    { id: "copy", label: t("access.role.copy"), onPick: () => copy(user) },
    { id: "copyGap", gap: true },
    ...items,
  ];
  return (
    <>
      <Menu
        look="wide"
        button={
          <Button small>
            {t("access.actions")}
            <ButtonChevron />
          </Button>
        }
        items={menu}
      />
      {windows}
    </>
  );
}
