import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { messagesQuery } from "../../core/i18n/I18n";
import { languageMissing } from "../../core/i18n/language";
import { findLanguage, type Language, type Messages } from "../../core/i18n/languages";
import en from "./words.en.json";
import ru from "./words.ru.json";

// Строки окна лежат в его коде: словарь консоли — мегабайт, окно его не ждёт. words.*.json пишет из lang/ команда
// pnpm lang --login; совпадение проверяет pnpm lang
const OWN = new Map<string, Messages>([
  ["ru", ru],
  ["en", en],
]);

/**
 * Язык окна входа. У языка нет своих строк окна — словарь грузится обычным путём, а окно остаётся на прежнем языке:
 * введённое не пропадает.
 */
export function LoginI18n({ code, children }: { code: string; children: ReactNode }) {
  const language = findLanguage(code);
  const own = OWN.get(language.code);
  const loaded = useQuery({ ...messagesQuery(code), enabled: !own });
  const messages = own ?? loaded.data;
  const [last, setLast] = useState<{ language: Language; messages: Messages } | null>(null);
  if (messages && last?.messages !== messages) setLast({ language, messages });
  const missing = !own && loaded.isError && !loaded.data;
  useEffect(() => {
    if (missing) languageMissing(language.code);
  }, [missing, language]);
  const shown = messages ? { language, messages } : last;
  const lang = shown?.language;
  useEffect(() => {
    if (!lang) return;
    document.documentElement.lang = lang.code;
    document.documentElement.dir = lang.dir;
  }, [lang]);
  return (
    shown && (
      <IntlProvider locale={shown.language.code} messages={shown.messages}>
        {children}
      </IntlProvider>
    )
  );
}
