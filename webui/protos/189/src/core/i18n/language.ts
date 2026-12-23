import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { apiStatus } from "../api/status";
import { findLanguage } from "./languages";

const KEY = "consolem.lang";
function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
/** Язык: ?lang= страницы, затем выбор прошлого раза, затем русский. */
/** news — язык сменили, уведомление о нём ещё не показано */
const language = createStore<{ code: string; news: boolean }>(() => {
  const { code } = findLanguage(new URLSearchParams(location.search).get("lang") ?? saved());
  apiStatus.setState({ lang: code });
  return { code, news: false };
});
export const useLanguage = () => useStore(language, (s) => s.code);
export const useLanguageNews = () => useStore(language, (s) => s.news);
export const languageNewsShown = () => {
  language.setState({ news: false });
};

/** Словаря нет: русский до перезагрузки, выбор человека остаётся */
export function languageMissing(code: string) {
  if (code === "ru") return;
  language.setState({ code: "ru", news: false });
  apiStatus.setState({ lang: "ru" });
}

/** Словарь уже загружен: меняет язык useSetLanguage (ui/useSetLanguage.ts). Ответ — прежний язык */
export function setLanguage(code: string): string {
  const before = language.getState().code;
  language.setState({ code, news: true });
  apiStatus.setState({ lang: code });
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Выбор живёт до перезагрузки
  }
  return before;
}
