import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, type ReactNode } from "react";
import { IntlProvider, useIntl, type PrimitiveType } from "react-intl";
import { findLanguage, loadMessages, type MessageKey } from "./languages";

export const messagesQuery = (code: string | null) => {
  const language = findLanguage(code);
  return queryOptions({
    queryKey: ["i18n", language.code],
    queryFn: () => loadMessages(language),
    staleTime: Infinity,
  });
};

/** Язык страницы. До загрузки словаря не рисуем ничего, чтобы ключи и чужой язык не мелькали. */
export function I18n({
  code,
  onMissing,
  children,
}: {
  code: string | null;
  onMissing?: (code: string) => void;
  children: ReactNode;
}) {
  const language = findLanguage(code);
  const messages = useQuery(messagesQuery(code));
  // Словарь запомненного языка не загрузился: консоль на русском лучше вечной «Консоль загружается…»
  const missing = messages.isError && !messages.data;
  useEffect(() => {
    if (missing) onMissing?.(language.code);
  }, [missing, language, onMissing]);
  useEffect(() => {
    document.documentElement.lang = language.code;
    document.documentElement.dir = language.dir;
  }, [language]);
  if (!messages.data) return null;
  return (
    <IntlProvider locale={language.code} messages={messages.data}>
      {children}
    </IntlProvider>
  );
}

/** Время на страницах — в часовом поясе системы. */
export function TimeZone({ zone, children }: { zone: string; children: ReactNode }) {
  const { locale, messages } = useIntl();
  return (
    <IntlProvider locale={locale} messages={messages} timeZone={zone}>
      {children}
    </IntlProvider>
  );
}

/** Текст по ключу словаря: t("rail.hardware"). */
export function useT() {
  const intl = useIntl();
  return useCallback(
    (id: MessageKey, values?: Record<string, PrimitiveType | Date>) => intl.formatMessage({ id }, values),
    [intl],
  );
}
