import { useEffect, useEffectEvent } from "react";
import { nav } from "../../../core/nav/nav";
import { pagePlace, parsePage } from "../../../core/nav/rulesPage";
import { useView, view, type AskedPage } from "../view";

/** Открыть страницу, чтобы сразу создать. Переход не состоялся — создания нет; ждёт ответа — и создание ждёт. */
export function askPage(page: AskedPage, tab?: string) {
  const arrive = () => {
    if (parsePage(nav.getState().place.option).type !== page) return false;
    view.setState({ asked: page });
    return true;
  };
  nav.getState().go(pagePlace({ type: page }, tab), { link: true });
  const { held } = nav.getState();
  if (!arrive() && held)
    nav.setState({
      held: () => {
        held();
        arrive();
      },
    });
}
/** Страница создаёт, если её открыли с просьбой. */
export function useAsked(page: AskedPage, run: () => void) {
  const asked = useView((s) => s.asked === page);
  const start = useEffectEvent(() => {
    // Эффект в разработке идёт дважды: вторую просьбу не принимать
    if (view.getState().asked !== page) return;
    view.setState({ asked: null });
    run();
  });
  useEffect(() => {
    if (asked) start();
  }, [asked]);
}
