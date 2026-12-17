import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { cancelLink, isLinkDraft } from "./catalogLink";
import { LinkDialog, UnlinkDialog } from "./LinkDialog";
import type { User } from "./model";
import { useCatalogPeople, useSavedCatalogs } from "./useCatalogUsers";

export interface LinkAction {
  id: string;
  label: string;
  disabled: boolean;
  title?: string | undefined;
  onPick: () => void;
}
/** Связь пользователя с каталогом: что можно сделать и окна. Одно и то же в меню и на странице. */
export function useLinkActions(user: User): { items: LinkAction[]; menu: MenuEntry[]; windows: ReactNode } {
  const t = useT();
  const { can } = useSystem();
  const on = useCatalogPeople() && can("applyAccess");
  const { server, myId, admin, change } = useAccess();
  const catalogs = useSavedCatalogs();
  const [open, setOpen] = useState<"link" | "unlink" | null>(null);
  const close = () => setOpen(null);
  if (!on) return { items: [], menu: [], windows: null };
  const why = !admin
    ? t("ldap.link.guarded")
    : user.id === myId
      ? t("ldap.link.self")
      : user.builtin
        ? t("ldap.link.builtin")
        : undefined;
  const noCatalogs = catalogs.length ? undefined : t("ldap.link.noCatalogs");
  const act = (id: string, label: string, off: string | undefined, onPick: () => void): LinkAction => ({
    id,
    label,
    disabled: off !== undefined,
    title: off,
    onPick,
  });
  const undo = act("linkUndo", t("ldap.link.undo"), why, () => {
    if (change(cancelLink(server, user.id))) toast(t("ldap.link.undone", { login: user.login }));
  });
  const items = user.catalogId
    ? [
        act("linkChange", t("ldap.link.change"), why ?? noCatalogs, () => setOpen("link")),
        isLinkDraft(server, user) ? undo : act("unlink", t("ldap.unlink"), why, () => setOpen("unlink")),
      ]
    : [act("link", t("ldap.link"), why ?? noCatalogs, () => setOpen("link"))];
  const windows = (
    <>
      {open === "link" && <LinkDialog user={user} onClose={close} />}
      {open === "unlink" && <UnlinkDialog user={user} onClose={close} />}
    </>
  );
  return { items, menu: items, windows };
}
