import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { adminsOf } from "../../form/twoFactor/admins";
import { commandsFor, useTwoFactorRights } from "../../form/twoFactor/queries";
import { ResetWindow } from "../../form/twoFactor/ResetWindow";
import { useTwoFactorScope } from "../../form/twoFactor/scope";
import { TwoFactorWindow } from "../../form/twoFactor/TwoFactorWindow";
import { useAccess } from "./AccessProvider";
import { userOf, type User } from "./model";
import { needOf } from "./twoFactorNeed";

/** Команды 2FA пользователя: в «Действиях» и в его карточке. Действуют сразу, мимо черновика. */
export function useTwoFactorActions(user: User) {
  const t = useT();
  const { server, today, admin, myId } = useAccess();
  const { ready } = useTwoFactorRights();
  const scope = useTwoFactorScope();
  const [open, setOpen] = useState<"on" | "off" | "reset" | null>(null);
  // У пользователя из черновика ключа ещё нет
  const saved = userOf(server, user.id);
  const adminOnly = !!saved && !admin && adminsOf(server, today)(saved);
  // Требование действует, когда его применили: черновик команду не меняет
  const required = !!saved && needOf(server, saved, today, scope).required;
  const menu = (ready && saved ? commandsFor(saved.twoFactorEnabled) : []).map((what) => {
    const reset = what === "off" && required && user.id !== myId;
    return {
      id: `twoFactor.${what}`,
      label: t(reset ? "tfaRule.reset.menu" : `twoFactor.menu.${what}`),
      disabled: adminOnly,
      title: adminOnly ? t("twoFactor.adminOnly") : undefined,
      onPick: () => setOpen(reset ? "reset" : what),
    };
  });
  const close = () => setOpen(null);
  const windows = (
    <>
      {(open === "on" || open === "off") && saved && <TwoFactorWindow what={open} user={saved} onClose={close} />}
      {open === "reset" && saved && <ResetWindow user={saved} onClose={close} />}
    </>
  );
  return { ready, adminOnly, menu, windows };
}
