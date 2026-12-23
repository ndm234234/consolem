import { useState, type ReactNode } from "react";
import { signOut } from "../../core/api/gen/contract";
import { loginPage } from "../../core/api/loginPage";
import { ApiError } from "../../core/api/problem";
import { apiStatus } from "../../core/api/status";
import { dropDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { learning } from "../../core/learn/mode";
import { dropPersonal, tellLeft } from "../../core/personal";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { leaving } from "./leaving";
import { ENDED, loginUrl } from "./state";
import { unsavedElsewhere } from "./tabs";

interface Exit {
  /** Человек нажал «Выйти» */
  leave: () => void;
  /** Что сделает «Выйти» */
  tip?: string;
  /** Сессия кончилась: closed — её закрыл сервер, иначе консоль закрывает её сама */
  expire: (closed: boolean) => void;
  /** «Выйти» нажали в другой вкладке: сессия у них одна */
  follow: () => void;
  /** Вопрос о правках и начатых мастерах: его рисует тот, у кого кнопка «Выйти» */
  question: ReactNode;
}

/**
 * Выход из консоли. Система умеет вход (signIn, signOut) — сессия закрывается и открывается окно входа консоли; иначе —
 * страница входа места из config.json. null — уходить некуда: учебный показ или место без страницы входа.
 */
export function useExit(): Exit | null {
  const t = useT();
  const { can } = useSystem();
  const [asking, setAsking] = useState<"here" | "elsewhere" | null>(null);
  if (learning) return null;
  const own = can("signIn");
  const page = own ? loginUrl() : loginPage();
  if (page === null) return null;
  // Компьютер бывает общим: правок, начатых мастеров и разговоров в браузере не остаётся
  const erase = () => {
    dropDrafts();
    dropPersonal();
    location.assign(page);
  };
  const go = async () => {
    if (leaving.getState().on) return;
    leaving.setState({ on: true });
    // Сессию места консоль не трогает. Ответ на выход потерян, но сервер уже отвечает 401 — сессии тоже нет
    if (!own || (await closeSession()) || apiStatus.getState().loggedOut) {
      // Только теперь: сервер не закрыл сессию — человек остаётся в консоли со своими правками
      tellLeft();
      erase();
      return;
    }
    // Сервер не закрыл сессию — консоль остаётся и говорит об этом. Закроет позже — 401 приведёт в окно входа
    leaving.setState({ on: false });
    toast(t("rail.signOutFailed"));
  };
  return {
    ...(own && { tip: t("rail.exitTip") }),
    // Вопрос — до выхода: ответ «Остаться» после него оставил бы человека в консоли без сессии
    leave: () => {
      if (unsaved()) setAsking("here");
      else void unsavedElsewhere().then((found) => (found ? setAsking("elsewhere") : go()));
    },
    follow: () => {
      if (leaving.getState().on) return;
      // О незаконченном в этой вкладке спросила та, где нажали «Выйти»
      leaving.setState({ on: true });
      erase();
    },
    expire: (closed) => {
      if (leaving.getState().on) return;
      const open = () => {
        location.assign(own ? loginUrl(ENDED) : page);
      };
      if (closed) {
        // Человек у экрана: браузер спросит о правках и начатых мастерах. Ответ «Остаться» — на экране причина
        if (unsaved()) toast(t("head.loggedOut"));
        open();
        return;
      }
      // У экрана никого нет: вопрос браузера оставил бы правки и консоль на виду. Правки объектов и мастера без
      // секретов вернёт следующий вход этого человека (core/draft/keep.ts, core/personal.ts), остальные пропадут.
      // Сервер молчит — уходим всё равно. Сессию места консоль не трогает
      leaving.setState({ on: true });
      if (own) void closeSession().then(open);
      else open();
    },
    question: asking && (
      <Confirm
        title={t("rail.exitAsk.title")}
        action={t("rail.exitAsk.reset")}
        cancel={t("rules.leave.stay")}
        onConfirm={() => void go()}
        onClose={() => setAsking(null)}
      >
        {t(asking === "here" ? "rail.exitAsk.text" : "rail.exitAsk.elsewhere")}
      </Confirm>
    ),
  };
}

const CLOSE_MS = 5000;
/** true — сессии больше нет: сервер её закрыл или её не было (401); false — отказал или молчит дольше CLOSE_MS. */
const closeSession = () =>
  Promise.race([
    signOut().then(
      () => true,
      (e: unknown) => e instanceof ApiError && e.status === 401,
    ),
    new Promise<boolean>((ok) => {
      setTimeout(ok, CLOSE_MS, false);
    }),
  ]);
/** Спросил бы браузер о правках, если закрыть страницу сейчас: отвечают те же обработчики beforeunload. */
export const unsaved = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
