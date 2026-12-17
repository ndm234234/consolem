import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { adminsOf } from "../../form/twoFactor/admins";
import { DisableManyWindow } from "../../form/twoFactor/DisableManyWindow";
import { KeysWindow } from "../../form/twoFactor/KeysWindow";
import { useTwoFactorRights, type Person } from "../../form/twoFactor/queries";
import { Button } from "../../ui/Button";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { useAccess } from "./AccessProvider";

/** «2FA» у выбранных пользователей: включить с ключами или выключить. Действует сразу, мимо черновика. */
export function TwoFactorPicked({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const { selectMax } = useSystem().limits;
  const { server, admin, today } = useAccess();
  const { ready, manager } = useTwoFactorRights();
  // Список на момент команды: включили — состояние у пользователей уже другое, а окно с ключами ещё открыто
  const [open, setOpen] = useState<{ what: "on" | "off"; people: Person[] } | null>(null);
  if (!ready) return null;

  const picked = new Set(ids);
  const isAdmin = adminsOf(server, today);
  const people = server.users
    .filter((u) => picked.has(u.id))
    .map((u) => ({
      id: u.id,
      login: u.login,
      name: u.name,
      on: u.twoFactorEnabled,
      admin: isAdmin(u),
    }));
  const free = people.filter((p) => admin || !p.admin);
  const entry = (what: "on" | "off", list: Person[], none: string): MenuEntry => {
    const why = !list.length
      ? none
      : list.length > selectMax
        ? t("twoFactor.users.tooMany", { n: selectMax })
        : undefined;
    return {
      id: what,
      label: t(`twoFactor.bulk.${what}`, { n: list.length }),
      disabled: why !== undefined,
      title: why,
      onPick: () => setOpen({ what, people: list }),
    };
  };
  const note = (id: string, label: string): MenuEntry => ({ id, gap: true, label });
  const admins = people.length - free.length;
  // Нового пользователя сервер ещё не знает: он только в черновике
  const fresh = ids.length - people.length;
  const items = [
    entry(
      "on",
      free.filter((p) => p.on !== true),
      t("twoFactor.bulk.noneOff"),
    ),
    entry(
      "off",
      free.filter((p) => p.on !== false),
      t("twoFactor.bulk.noneOn"),
    ),
    ...(admins ? [note("admins", t("twoFactor.bulk.skippedAdmins", { n: admins }))] : []),
    ...(fresh ? [note("fresh", t("twoFactor.bulk.skippedNew", { n: fresh }))] : []),
  ];
  const close = () => setOpen(null);
  return (
    <>
      <Menu
        look="wide"
        button={
          <Button
            small
            disabled={!ids.length || !manager}
            title={t(manager ? "twoFactor.bulk.hint" : "twoFactor.managerOnly")}
          >
            {t("twoFactor.label")}
          </Button>
        }
        items={items}
      />
      {open?.what === "on" && <KeysWindow people={open.people} onClose={close} />}
      {open?.what === "off" && <DisableManyWindow people={open.people} onClose={close} />}
    </>
  );
}
