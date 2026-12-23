import { useState, type ReactNode } from "react";
import { signOut } from "../../core/api/gen/contract";
import { loginPage } from "../../core/api/loginPage";
import { ApiError } from "../../core/api/problem";
import { apiStatus } from "../../core/api/status";
import { clearPlan } from "../../core/draft/clear";
import { drafts } from "../../core/draft/drafts";
import { comesBack } from "../../core/draft/keep";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { learning } from "../../core/learn/mode";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { leaving } from "./leaving";
import { ENDED, loginUrl } from "./state";

interface Exit {
  /** Человек нажал «Выйти» */
  leave: () => void;
  /** Что сделает «Выйти» */
  tip?: string;
  /** Сессия кончилась: closed — её закрыл сервер, иначе консоль закрывает её сама */
  expire: (closed: boolean) => void;
  /** Вопрос о непримененных правках: его рисует тот, у кого кнопка «Выйти» */
  question: ReactNode;
}

/**
 * Выход из консоли. Система умеет вход (signIn, signOut) — сессия закрывается и открывается окно входа консоли; иначе —
 * страница входа места из config.json. null — уходить некуда: учебный показ или место без страницы входа.
 */
export function useExit(): Exit | null {
  const t = useT();
  const system = useSystem();
  // Вопрос о правках; kept — среди них есть те, что следующий вход вернёт
  const [asking, setAsking] = useState<{ kept: boolean } | null>(null);
  if (learning) return null;
  if (!system.can("signIn")) {
    const page = loginPage();
    if (page === null) return null;
    const go = () => {
      location.assign(page);
    };
    return { leave: go, expire: go, question: null };
  }
  /** reset — правки не нужны: следующий вход их не вернёт */
  const go = async (reset = false) => {
    if (leaving.getState().on) return;
    leaving.setState({ on: true });
    // Ответ на выход потерян, но сервер уже отвечает 401 — сессии тоже нет
    if ((await closeSession()) || apiStatus.getState().loggedOut) {
      // Только теперь: сервер не закрыл сессию — человек остаётся в консоли со своими правками
      if (reset) clearPlan();
      location.assign(loginUrl());
      return;
    }
    // Сервер не закрыл сессию — консоль остаётся и говорит об этом. Закроет позже — 401 приведёт в окно входа
    leaving.setState({ on: false });
    toast(t("rail.signOutFailed"));
  };
  return {
    tip: t("rail.exitTip"),
    // Вопрос — до выхода: ответ «Остаться» после него оставил бы человека в консоли без сессии
    leave: () => {
      if (unsaved()) setAsking({ kept: comesBack(system, drafts.getState()) });
      else void go();
    },
    expire: (closed) => {
      if (leaving.getState().on) return;
      const open = () => {
        location.assign(loginUrl(ENDED));
      };
      if (closed) {
        // Человек у экрана: браузер спросит о непримененных правках. Ответ «Остаться» — на экране причина
        if (unsaved()) toast(t("head.loggedOut"));
        open();
        return;
      }
      // У экрана никого нет: вопрос браузера оставил бы правки и консоль на виду. Правки объектов без секретов вернёт
      // следующий вход (core/draft/keep.ts), остальные пропадут. Сервер молчит — уходим всё равно
      leaving.setState({ on: true });
      void closeSession().then(open);
    },
    question: asking && (
      <Confirm
        title={t("rail.exitAsk.title")}
        action={t("rail.exit")}
        cancel={t("rules.leave.stay")}
        other={asking.kept ? { action: t("rail.exitAsk.reset"), onClick: () => void go(true) } : undefined}
        onConfirm={() => void go()}
        onClose={() => setAsking(null)}
      >
        {t("rail.exitAsk.text")}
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
const unsaved = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
