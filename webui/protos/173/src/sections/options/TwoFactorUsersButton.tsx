import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useTwoFactorRights } from "../../form/twoFactor/queries";
import { UsersWindow } from "../../form/twoFactor/UsersWindow";
import { Button } from "../../ui/Button";

/** «Пользователи…» у опции «Двухфакторная аутентификация»: вход по коду у нескольких пользователей сразу. */
export function TwoFactorUsersButton() {
  const t = useT();
  const { can } = useSystem();
  const { ready, manager } = useTwoFactorRights();
  const [open, setOpen] = useState(false);
  if (!ready || !can("getAccess") || !can("listAccessUsers")) return null;
  return (
    <>
      <Button
        small
        disabled={!manager}
        title={manager ? undefined : t("twoFactor.managerOnly")}
        onClick={() => setOpen(true)}
      >
        {t("twoFactor.users.open")}
      </Button>
      {open && <UsersWindow onClose={() => setOpen(false)} />}
    </>
  );
}
