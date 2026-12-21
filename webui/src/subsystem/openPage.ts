import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Outcome } from "../core/draft/apply";
import type { DraftSync } from "./draftSync";

interface OpenPage {
  /** Страница объекта, чья рамка сейчас открыта */
  sync: DraftSync | null;
  invalid: boolean;
  /** Поля, которые страница показывает и сама отмечает по отказу: указатели, как Problem.errors[].field */
  fields: readonly string[];
}
export const openPage = createStore<OpenPage>(() => ({ sync: null, invalid: false, fields: [] }));

/** Страница нашла ошибку ввода: план показать нельзя. */
export const usePageInvalid = () => useStore(openPage, (s) => s.invalid);

/** Открыта страница, и это поле — на ней: отказ сервера она покажет у себя. */
export const isOnPage = (field: string) => {
  const { sync, fields } = openPage.getState();
  return sync !== null && fields.includes(field);
};

/** До плана: забрать у страницы неотправленный ввод. false — страница не ответила. */
export const flushPage = async () => (await openPage.getState().sync?.flush()) ?? true;

/** Проверка плана не прошла: ошибки полей — странице. */
export const tellPageErrors = () => openPage.getState().sync?.refused();

/** Запись плана: итог узнаёт и страница. */
export function applyWithPage(run: () => Promise<Outcome>): Promise<Outcome> {
  const { sync } = openPage.getState();
  return sync ? sync.apply(run) : run();
}
