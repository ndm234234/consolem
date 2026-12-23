import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { loginPage } from "../core/api/loginPage";
import { useT } from "../core/i18n/I18n";
import { meQuery } from "../core/kinds/queries";
import { commandsFor, useMyTwoFactor, useTwoFactorRights } from "../form/twoFactor/queries";
import { TwoFactorWindow } from "../form/twoFactor/TwoFactorWindow";
import { Button } from "../ui/Button";
import { ButtonChevron } from "../ui/Chevron";
import { Icon } from "../ui/Icon";
import { Popover, PopoverClose } from "../ui/Popover";
import { ActAs } from "./ActAs";

export function UserMenu() {
  const t = useT();
  const login = useQuery(meQuery).data?.login ?? "";
  const exit = loginPage();
  const { myId } = useTwoFactorRights();
  const byCode = useMyTwoFactor();
  const [open, setOpen] = useState<"on" | "off" | null>(null);
  const face = (
    <span className="uav" aria-hidden="true">
      <Icon name="user" size={16} />
    </span>
  );
  return (
    <div className="umenu">
      <Popover
        className="upop"
        button={
          <button type="button" id="ubtn" className="ubtn" aria-label={t("rail.user", { login })} title={login}>
            {face}
            <span className="uname">{login}</span>
            <span className="uchev up" aria-hidden="true">
              <ButtonChevron />
            </span>
          </button>
        }
      >
        <div className="uhead">
          {face}
          <b>{login}</b>
        </div>
        <ActAs />
        {byCode &&
          commandsFor(byCode.on).map((what) => (
            <PopoverClose
              key={what}
              button={
                <Button small onClick={() => setOpen(what)}>
                  {t(`twoFactor.menu.${what}`)}
                </Button>
              }
            />
          ))}
        {exit !== null && (
          <button
            type="button"
            className="usign"
            onClick={() => {
              location.assign(exit);
            }}
          >
            {t("rail.exit")}
          </button>
        )}
      </Popover>
      {open && myId !== undefined && (
        <TwoFactorWindow inShell what={open} user={{ id: myId, login }} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
