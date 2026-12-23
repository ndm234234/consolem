import { useEffect, type ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { I18n } from "../../core/i18n/I18n";
import { languageMissing } from "../../core/i18n/language";
import { findLanguage, type Messages } from "../../core/i18n/languages";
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

/** Язык окна входа. У языка нет своих строк окна — словарь грузится обычным путём. */
export function LoginI18n({ code, children }: { code: string; children: ReactNode }) {
  const language = findLanguage(code);
  const messages = OWN.get(language.code);
  useEffect(() => {
    document.documentElement.lang = language.code;
    document.documentElement.dir = language.dir;
  }, [language]);
  return messages ? (
    <IntlProvider locale={language.code} messages={messages}>
      {children}
    </IntlProvider>
  ) : (
    <I18n code={code} onMissing={languageMissing}>
      {children}
    </I18n>
  );
}
