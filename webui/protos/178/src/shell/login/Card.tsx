import { useState, type FormEvent, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { setLanguage, useLanguage } from "../../core/i18n/language";
import { LANGUAGES } from "../../core/i18n/languages";
import { Icon } from "../../ui/Icon";
import { theme } from "../../ui/theme";

interface Props {
  onSubmit: () => void;
  /** Что ввести: поля и сообщения */
  fields: ReactNode;
  /** Главная кнопка и ссылки под ней */
  act: ReactNode;
  /** Домены и ответ каждого */
  side: ReactNode;
}
/**
 * Окно входа в две колонки: слева — что ввести и кнопка, справа — домены. Одна форма: Enter в любом поле
 * отправляет её. На узком экране — одна колонка: поля, домены, кнопка.
 */
export function Card({ onSubmit, fields, act, side }: Props) {
  const t = useT();
  return (
    <form
      className="lg-card"
      noValidate
      aria-labelledby="lg-title"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <header className="lg-hd">
        <span className="lg-logo" aria-hidden="true">
          <Icon name="cctv" size={20} />
        </span>
        <h1 id="lg-title">{t("login.title")}</h1>
      </header>
      <div className="lg-fields">{fields}</div>
      <div className="lg-act">{act}</div>
      <div className="lg-side">{side}</div>
      <Foot />
    </form>
  );
}

/** Язык и тема: до входа человек должен прочитать окно. */
function Foot() {
  const t = useT();
  const lang = useLanguage();
  const [, flip] = useState(theme.get);
  return (
    <footer className="lg-ft">
      <select
        className="lg-lang"
        aria-label={t("login.language")}
        value={lang}
        onChange={(e) => setLanguage(e.target.value)}
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-icon"
        aria-label={t("head.theme")}
        title={t("head.theme")}
        onClick={() => flip(theme.toggle())}
      >
        <Icon name="sun-moon" size={16} />
      </button>
    </footer>
  );
}
