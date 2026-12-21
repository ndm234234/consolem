import { useQueryClient } from "@tanstack/react-query";
import { messagesQuery, useT } from "../core/i18n/I18n";
import { setLanguage } from "../core/i18n/language";
import { toast } from "./toasts";

/**
 * Сменить язык. Сначала словарь, потом язык: пока файл грузится, экран прежний. Файла нет — консоль на сервере
 * обновили, и у словаря новое имя: язык прежний, новую версию даёт перезагрузка. true — язык сменился.
 */
export function useSetLanguage() {
  const t = useT();
  const client = useQueryClient();
  return async (code: string): Promise<boolean> => {
    try {
      await client.query(messagesQuery(code));
    } catch {
      toast(t("rail.languageFailed"), { label: t("ui.reload"), secs: 20, run: () => location.reload() });
      return false;
    }
    setLanguage(code);
    // Подписи сервера — на новом языке
    void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "i18n" });
    return true;
  };
}
