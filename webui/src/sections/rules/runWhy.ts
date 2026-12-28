import type { MessageKey } from "../../core/i18n/languages";

interface State {
  /** Включено ли правило на сервере и в черновике */
  saved: boolean;
  edited: boolean;
  pending: boolean;
  broken: boolean;
  dirty: boolean;
}
/** Почему «Запустить сейчас» не нажать — словами, что сделать. Текст стоит под кнопкой. null — нажать можно. */
export function runWhy({ saved, edited, pending, broken, dirty }: State): MessageKey | null {
  if (pending) return "rules.runWhy.pending";
  if (broken) return "rules.runWhy.broken";
  // Правило уже включили в черновике — осталось применить
  if (!saved && !edited) return "rules.runWhy.off";
  return dirty ? "rules.runWhy.dirty" : null;
}
