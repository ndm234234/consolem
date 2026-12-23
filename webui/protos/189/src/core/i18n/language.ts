import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { apiStatus } from "../api/status";
import { findLanguage } from "./languages";

/** Прототип 189: язык один — английский. ?lang= и выбор, который сделали в общей консоли, не действуют. */
const language = createStore<{ code: string; news: boolean }>(() => {
  const { code } = findLanguage("en");
  apiStatus.setState({ lang: code });
  return { code, news: false };
});
export const useLanguage = () => useStore(language, (s) => s.code);
export const useLanguageNews = () => useStore(language, (s) => s.news);
export const languageNewsShown = () => {
  language.setState({ news: false });
};

/** Словаря нет: другого языка в прототипе нет, страница просит перезагрузить */
export function languageMissing(code: string) {
  apiStatus.setState({ lang: code });
}

/** Словарь уже загружен: меняет язык useSetLanguage (ui/useSetLanguage.ts). Ответ — прежний язык */
export function setLanguage(code: string): string {
  const before = language.getState().code;
  language.setState({ code, news: true });
  apiStatus.setState({ lang: code });
  return before;
}
