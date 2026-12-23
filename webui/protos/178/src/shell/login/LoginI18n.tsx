import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { messagesQuery } from "../../core/i18n/I18n";
import { languageMissing } from "../../core/i18n/language";
import { findLanguage, type Language, type Messages } from "../../core/i18n/languages";
import loginEn from "../../core/i18n/login.en.json";
import loginRu from "../../core/i18n/login.ru.json";
import sharedEn from "./shared.en.json";
import sharedRu from "./shared.ru.json";

// Строки окна лежат в его коде: словарь консоли — мегабайт, окно его не ждёт. shared.*.json — строки общих компонентов,
// копия из lang/ (совпадение проверяет tests/login-messages.test.ts)
const OWN = new Map<string, Messages>([
  ["ru", { ...sharedRu, ...loginRu }],
  ["en", { ...sharedEn, ...loginEn }],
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
