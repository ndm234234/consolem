import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Tips } from "../../ui/Tips";
import "./login.css";
import { NewPassword, Supervisor, TwoFactor } from "./Steps";
import { SignIn } from "./SignIn";
import { STATES, domainsOf, keepState, stateFromUrl, type LoginState } from "./stub";

const STATE_NAMES: Record<LoginState, MessageKey> = {
  start: "login.state.start",
  first: "login.state.first",
  one: "login.state.one",
  many: "login.state.many",
  busy: "login.state.busy",
  partial: "login.state.partial",
  wrong: "login.state.wrong",
  wrong1: "login.state.wrong1",
  twofa: "login.state.twofa",
  twofa1: "login.state.twofa1",
  password: "login.state.password",
  supervisor: "login.state.supervisor",
  expired: "login.state.expired",
};

/** Окно входа: один логин и пароль на все домены системы. ?login=<состояние> открывает шаг сразу. */
export function LoginPage() {
  // key меняет полоса заглушки и «Назад»: шаг начинается заново
  const [view, setView] = useState({ state: stateFromUrl(), key: 0 });
  const show = (state: LoginState) => {
    keepState(state);
    setView((v) => ({ state, key: v.key + 1 }));
  };
  const { state, key } = view;
  const back = () => show("start");
  const step =
    state === "twofa" || state === "twofa1" ? (
      <TwoFactor key={key} domains={domainsOf(state)} onBack={back} />
    ) : state === "password" ? (
      <NewPassword key={key} onBack={back} />
    ) : state === "supervisor" ? (
      <Supervisor key={key} onBack={back} />
    ) : (
      <SignIn key={key} state={state} onRestart={back} />
    );
  return (
    <div className="lg-page">
      <main className="lg-main">{step}</main>
      <StubBar state={state} names={STATE_NAMES} onPick={show} />
      <Tips />
    </div>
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
