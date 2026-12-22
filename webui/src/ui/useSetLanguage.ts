import { useQueryClient } from "@tanstack/react-query";
import { messagesQuery, useT } from "../core/i18n/I18n";
import { setLanguage } from "../core/i18n/language";
import { findLanguage } from "../core/i18n/languages";
import { toast } from "./toasts";
import { useNoteSetting } from "./useNoteSetting";

/**
 * Сменить язык. Сначала словарь, потом язык: пока файл грузится, экран прежний. Файла нет — консоль на сервере
 * обновили, и у словаря новое имя: язык прежний, новую версию даёт перезагрузка. true — язык сменился.
 */
export function useSetLanguage() {
  const t = useT();
  const client = useQueryClient();
  const note = useNoteSetting();
  return async (code: string): Promise<boolean> => {
    try {
      await client.query(messagesQuery(code));
    } catch {
      toast(t("rail.languageFailed"), { label: t("ui.reload"), secs: 20, run: () => location.reload() });
      return false;
    }
    const before = setLanguage(code);
    note(t("opt.language"), findLanguage(before).name, findLanguage(code).name);
    // Подписи сервера — на новом языке
    void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "i18n" });
    return true;
  };
}
