import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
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
  /** Первый вход: адрес домена вводят раньше логина — и Tab идёт так же */
  sideFirst?: boolean;
}
/**
 * Окно входа: шапка, слева — что ввести и кнопка, справа — домены. Одна форма: Enter в любом поле отправляет её.
 * Размер окна один во всех состояниях (boot.css): списку не хватает места — он прокручивается в своей колонке.
 */
export function Card({ onSubmit, fields, act, side, sideFirst = false }: Props) {
  // Tab идёт так, как стоят части окна: в одной колонке домены — между полями и кнопкой (login.css)
  const column = useSyncExternalStore(watchColumn, isColumn);
  const parts = {
    fields: <div className="lg-fields">{fields}</div>,
    act: <div className="lg-act">{act}</div>,
    side: <div className="lg-side">{side}</div>,
  };
  const order: (keyof typeof parts)[] = sideFirst
    ? ["side", "fields", "act"]
    : column
      ? ["fields", "side", "act"]
      : ["fields", "act", "side"];
  return (
    <form
      className="lg-card"
      noValidate
      aria-labelledby="lg-title"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Head />
      {order.map((name) => (
        <Fragment key={name}>{parts[name]}</Fragment>
      ))}
    </form>
  );
}

// Граница та же, что в login.css и boot.css
const COLUMN = "(max-width: 760px)";
const isColumn = () => matchMedia(COLUMN).matches;
const watchColumn = (changed: () => void) => {
  const query = matchMedia(COLUMN);
  query.addEventListener("change", changed);
  return () => {
    query.removeEventListener("change", changed);
  };
};

/** Шапка: чьё окно, язык и тема. Язык виден сразу: его ищет тот, кто окно прочитать не может. */
function Head() {
  const t = useT();
  const lang = useLanguage();
  const [, flip] = useState(theme.get);
  return (
    <header className="lg-hd">
      <span className="lg-logo" aria-hidden="true">
        <Icon name="cctv" size={20} />
      </span>
      <h1 id="lg-title">{t("login.title")}</h1>
      <span className="lg-lang">
        <Icon name="globe" size={16} />
        <select aria-label={t("login.language")} value={lang} onChange={(e) => setLanguage(e.target.value)}>
          {LANGUAGES.map((l) => (
            // Язык назван на нём самом: его находят, не зная языка окна
            <option key={l.code} value={l.code} lang={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </span>
      <button
        type="button"
        className="btn btn-icon"
        aria-label={t("head.theme")}
        title={t("head.theme")}
        onClick={() => flip(theme.toggle())}
      >
        <Icon name="sun-moon" size={16} />
      </button>
    </header>
  );
}
