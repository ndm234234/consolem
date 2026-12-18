import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { signOut } from "../core/api/gen/contract";
import { ApiError } from "../core/api/problem";
import { loginPage } from "../core/api/loginPage";
import { LANGUAGES } from "../core/i18n/languages";
import { languageNewsShown, setLanguage, useLanguage, useLanguageNews } from "../core/i18n/language";
import { useT } from "../core/i18n/I18n";
import { meQuery } from "../core/kinds/queries";
import { useSystem } from "../core/kinds/SystemProvider";
import { commandsFor, useMyTwoFactor, useTwoFactorRights } from "../form/twoFactor/queries";
import { TwoFactorWindow } from "../form/twoFactor/TwoFactorWindow";
import { Button } from "../ui/Button";
import { ButtonChevron } from "../ui/Chevron";
import { Icon } from "../ui/Icon";
import { Popover, PopoverClose } from "../ui/Popover";
import { toast } from "../ui/toasts";
import { ActAs } from "./ActAs";
import { loginUrl } from "./login/state";

export function UserMenu() {
  const t = useT();
  const client = useQueryClient();
  const lang = useLanguage();
  const login = useQuery(meQuery).data?.login ?? "";
  const { can } = useSystem();
  // Прототип 178: система входит и выходит из консоли (signIn и signOut) — «Выйти» закрывает сессию и ведёт в окно входа
  // консоли; иначе — на страницу входа системы из config.json, а без неё — в окно входа прототипа (только вид)
  const own = can("signIn") && can("signOut");
  const exit = own ? loginUrl() : (loginPage() ?? loginUrl());
  const leave = async () => {
    // Сессии уже нет (401) — выходить не из чего. Другой отказ или нет связи — сессия жива: консоль остаётся и говорит это
    const alive =
      own &&
      (await signOut().then(
        () => false,
        (e: unknown) => !(e instanceof ApiError && e.status === 401),
      ));
    if (alive) toast(t("login.signOutFailed"));
    else location.assign(exit);
  };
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
        <button type="button" className="usign" title={t("login.exitTip")} onClick={() => void leave()}>
          {t("rail.exit")}
        </button>
      </Popover>
      {open && myId !== undefined && (
        <TwoFactorWindow inShell what={open} user={{ id: myId, login }} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
