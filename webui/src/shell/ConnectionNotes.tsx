import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { apiStatus } from "../core/api/status";
import { useT } from "../core/i18n/I18n";
import { hideToast, note, toast } from "../ui/toasts";
import { useExit } from "./login/useExit";

/** Сессия кончилась или бэкенд запускается. */
export function ConnectionNotes() {
  const t = useT();
  const loggedOut = useStore(apiStatus, (s) => s.loggedOut);
  const waiting = useStore(apiStatus, (s) => s.waiting);
  const exit = useExit();
  const leave = useEffectEvent(() => {
    if (exit) exit.expire(true);
    else toast(t("head.loggedOut"));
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
