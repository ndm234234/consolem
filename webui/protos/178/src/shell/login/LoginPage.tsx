import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { setLanguage, useLanguage } from "../../core/i18n/language";
import { LANGUAGES, type MessageKey } from "../../core/i18n/languages";
import { Icon } from "../../ui/Icon";
import { theme } from "../../ui/theme";
import { Tips } from "../../ui/Tips";
import "./login.css";
import { NewPassword, Supervisor, TwoFactor } from "./Steps";
import { SignIn } from "./SignIn";
import { STATES, keepState, stateFromUrl, type LoginState } from "./stub";

const STATE_NAMES: Record<LoginState, MessageKey> = {
  start: "login.state.start",
  first: "login.state.first",
  one: "login.state.one",
  many: "login.state.many",
  busy: "login.state.busy",
  partial: "login.state.partial",
  wrong: "login.state.wrong",
  twofa: "login.state.twofa",
  password: "login.state.password",
  supervisor: "login.state.supervisor",
  expired: "login.state.expired",
};

/** Окно входа: один логин и пароль на все домены системы. ?login=<состояние> открывает шаг сразу. */
export function LoginPage() {
  const t = useT();
  // key меняет полоса заглушки и «Назад»: шаг начинается заново
  const [view, setView] = useState({ state: stateFromUrl(), key: 0 });
  const show = (state: LoginState) => {
    keepState(state);
    setView((v) => ({ state, key: v.key + 1 }));
  };
  const { state, key } = view;
  const back = () => show("start");
  const step =
    state === "twofa" ? (
      <TwoFactor key={key} onBack={back} />
    ) : state === "password" ? (
      <NewPassword key={key} onBack={back} />
    ) : state === "supervisor" ? (
      <Supervisor key={key} onBack={back} />
    ) : (
      <SignIn key={key} state={state} onRestart={back} />
    );
  return (
    <div className="lg-page">
      <main className="lg-card" aria-labelledby="lg-title">
        <header className="lg-hd">
          <span className="lg-logo" aria-hidden="true">
            <Icon name="cctv" size={20} />
          </span>
          <h1 id="lg-title">{t("login.title")}</h1>
        </header>
        {step}
        <Foot />
      </main>
      <StubBar state={state} names={STATE_NAMES} onPick={show} />
      <Tips />
    </div>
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

/** Только в прототипе: выбор состояния для показа. */
function StubBar({
  state,
  names,
  onPick,
}: {
  state: LoginState;
  names: Record<LoginState, MessageKey>;
  onPick: (s: LoginState) => void;
}) {
  const t = useT();
  return (
    <div className="lg-stub" role="note">
      <span>{t("login.stub")}</span>
      <label>
        {t("login.stubState")}{" "}
        <select
          value={state}
          onChange={(e) => {
            const next = STATES.find((s) => s === e.target.value);
            if (next) onPick(next);
          }}
        >
          {STATES.map((s) => (
            <option key={s} value={s}>
              {t(names[s])}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
