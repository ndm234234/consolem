import type { useT } from "../../core/i18n/I18n";
import { matches } from "../../ui/pages";
import { pageLabel, type Page } from "./pages";
import type { Setting } from "./settings";

type T = ReturnType<typeof useT>;

/** Запрос называет саму страницу. */
export const isPageHit = (page: Page, q: string, t: T, name = t(pageLabel(page.id))) =>
  matches(q, name, page.words && t(page.words));

/** Опции страницы, которые нашёл поиск. */
export const hitsOf = (page: Page, settings: readonly Setting[], q: string, t: T) =>
  isPageHit(page, q, t)
    ? settings
    : settings.filter((s) => matches(q, t(s.label), s.help && t(s.help), t(s.card), t(pageLabel(page.id))));
