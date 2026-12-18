import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { loginPage } from "../core/api/loginPage";
import { apiStatus } from "../core/api/status";
import { useSystem } from "../core/kinds/SystemProvider";
import { useT } from "../core/i18n/I18n";
import { hideToast, note, toast } from "../ui/toasts";
import { ENDED, loginUrl } from "./login/state";

/** Сессия кончилась или бэкенд запускается. */
export function ConnectionNotes() {
  const t = useT();
  const loggedOut = useStore(apiStatus, (s) => s.loggedOut);
  const waiting = useStore(apiStatus, (s) => s.waiting);
  const { can } = useSystem();
  const leave = useEffectEvent(() => {
    // Прототип 177: система умеет вход из консоли — её окно входа со строкой «Сессия закончилась»
    const page = loginPage();
    if (can("signIn")) location.assign(loginUrl(ENDED));
    else if (page === null) toast(t("head.loggedOut"));
    else location.assign(page);
  });
  useEffect(() => {
    if (loggedOut) leave();
  }, [loggedOut]);
  // «Запускается» — только по params.reason: starting (BACKEND.md, 503), иначе — «сервер недоступен»
  const tell = useEffectEvent((w: { sec: number; starting: boolean }) =>
    note(t(w.starting ? "head.starting" : "head.unavailable", { n: w.sec })),
  );
  // Уведомление держится всё ожидание; каждый повтор (новый n) сменяет его
  useEffect(() => {
    if (waiting === null) return;
    const id = tell(waiting);
    return () => {
      hideToast(id);
    };
  }, [waiting]);
  return null;
}
