import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { loginPage } from "../core/api/loginPage";
import { LANGUAGES } from "../core/i18n/languages";
import { languageNewsShown, setLanguage, useLanguage, useLanguageNews } from "../core/i18n/language";
import { useT } from "../core/i18n/I18n";
import { meQuery } from "../core/kinds/queries";
import { commandsFor, useMyTwoFactor, useTwoFactorRights } from "../form/twoFactor/queries";
import { TwoFactorWindow } from "../form/twoFactor/TwoFactorWindow";
import { Button } from "../ui/Button";
import { ButtonChevron } from "../ui/Chevron";
import { Icon } from "../ui/Icon";
import { Popover, PopoverClose } from "../ui/Popover";
import { toast } from "../ui/toasts";
import { ActAs } from "./ActAs";
import { loginUrl } from "./login/stub";

export function UserMenu() {
  const t = useT();
  const client = useQueryClient();
  const lang = useLanguage();
  const login = useQuery(meQuery).data?.login ?? "";
  // Прототип 177: на встроенном сервере страницы входа нет — «Выйти» ведёт в окно входа прототипа (заглушка)
  const exit = loginPage() ?? loginUrl();
  const { myId } = useTwoFactorRights();
  const byCode = useMyTwoFactor();
  const [open, setOpen] = useState<"on" | "off" | null>(null);
  // Сменили язык — уведомление уже на новом языке, как в старой консоли
  const news = useLanguageNews();
  useEffect(() => {
    if (!news) return;
    languageNewsShown();
    toast(t("rail.languageSet", { name: LANGUAGES.find((l) => l.code === lang)?.name ?? lang }));
  }, [news, lang, t]);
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
        <label>
          <span>{t("rail.language")}</span>
          <select
            value={lang}
            onChange={(e) => {
              setLanguage(e.target.value);
              // Подписи сервера — на новом языке
              void client.invalidateQueries();
            }}
          >
            {LANGUAGES.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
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
        <button
          type="button"
          className="usign"
          title={t("login.exitTip")}
          onClick={() => {
            location.assign(exit);
          }}
        >
          {t("rail.exit")}
        </button>
      </Popover>
      {open && myId !== undefined && (
        <TwoFactorWindow inShell what={open} user={{ id: myId, login }} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
