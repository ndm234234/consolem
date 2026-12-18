import { useRef, useState, type FormEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { Domains } from "./Domains";
import { PasswordInput, Field } from "./fields";
import { DOMAINS, MANY, STUB, openConsole, type Domain, type LoginState } from "./stub";

const domainsOf = (state: LoginState): Domain[] =>
  state === "many" ? MANY : state === "one" ? DOMAINS.slice(0, 1) : DOMAINS;
/** Эти состояния — после попытки входа: логин уже введён */
const AFTER = new Set<LoginState>(["busy", "wrong", "noanswer", "locked", "schedule", "expired"]);

interface Props {
  state: LoginState;
  onState: (s: LoginState) => void;
}
/** Логин, пароль и домены: один вход на все отмеченные домены. */
export function SignIn({ state, onState }: Props) {
  const t = useT();
  const [domains, setDomains] = useState(() => domainsOf(state));
  const [picked, setPicked] = useState(() => new Set(domains.map((d) => d.id)));
  const [login, setLogin] = useState(AFTER.has(state) ? STUB.login : "");
  const [password, setPassword] = useState(state === "busy" || state === "noanswer" ? "secret-stub" : "");
  const [remember, setRemember] = useState(false);
  const [tried, setTried] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const busy = state === "busy";
  const closed = state === "locked" || state === "schedule";
  const closedTip =
    state === "locked"
      ? t("login.lockedTip", { time: STUB.lockedUntil })
      : state === "schedule"
        ? t("login.scheduleTip", { when: STUB.scheduleOpens })
        : undefined;
  const empty = !login.trim() || !password;
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || closed) return;
    if (empty) {
      setTried(true);
      return;
    }
    onState("busy");
    setTimeout(openConsole, STUB.answerMs);
  };
  return (
    <form className="lg-form" onSubmit={submit} noValidate>
      <Notes state={state} onRetry={submit} />
      <Field label={t("login.login")}>
        {(id) => (
          <input
            id={id}
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            // Заглушка: окно входа и есть страница, фокус — в первое пустое поле
            autoFocus={!login}
            readOnly={busy}
            aria-invalid={tried && !login.trim()}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("login.password")} error={tried && empty ? t("login.fillIn") : null}>
        {(id) => (
          <PasswordInput
            id={id}
            input={passwordInput}
            autoComplete="current-password"
            autoFocus={!!login && !password}
            readOnly={busy}
            invalid={state === "wrong" || (tried && !password)}
            value={password}
            onChange={setPassword}
          />
        )}
      </Field>
      {domains.length > 1 && (
        <Domains
          domains={domains}
          picked={picked}
          busy={busy}
          onPick={setPicked}
          onAdd={(d) => {
            setDomains([...domains, d]);
            setPicked(new Set([...picked, d.id]));
          }}
        />
      )}
      <label className="lg-chk">
        <input type="checkbox" checked={remember} disabled={busy} onChange={(e) => setRemember(e.target.checked)} />
        {t("login.remember")}
      </label>
      {/* Своя кнопка, а не Button: Enter в поле отправляет форму только кнопкой type="submit" */}
      <button
        type="submit"
        className="btn pri lg-wide"
        disabled={closed}
        title={closedTip}
        {...(busy && { "data-loading": "", "aria-busy": true, "aria-disabled": true })}
      >
        {t("login.submit")}
      </button>
    </form>
  );
}

/** Сообщение над полями: почему вход не удался или закрыт. */
function Notes({ state, onRetry }: { state: LoginState; onRetry: () => void }) {
  const t = useT();
  if (state === "expired")
    return (
      <div className="nt lg-nt" role="status">
        <Icon name="clock" size={16} />
        <span>{t("login.expired", { min: STUB.idleMinutes })}</span>
      </div>
    );
  if (state === "wrong")
    return (
      <div className="nt err lg-nt" role="alert">
        <Icon name="circle-x" size={16} />
        <span>{t("login.wrong", { n: STUB.attemptsLeft, min: STUB.lockMinutes })}</span>
      </div>
    );
  if (state === "noanswer")
    return (
      <div className="nt err lg-nt" role="alert">
        <Icon name="unplug" size={16} />
        <span>
          {t("login.noAnswer", { address: STUB.server })}{" "}
          <button type="button" className="btn s" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </span>
      </div>
    );
  if (state === "locked")
    return (
      <div className="nt err lg-nt" role="alert">
        <Icon name="lock" size={16} />
        <span>
          {t("login.locked", { login: STUB.login, time: STUB.lockedUntil, n: STUB.fails })}
          <small>{t("login.lockedHelp")}</small>
        </span>
      </div>
    );
  if (state === "schedule")
    return (
      <div className="nt bk-warn lg-nt" role="alert">
        <Icon name="calendar-days" size={16} />
        <span>
          {t("login.schedule", { schedule: STUB.schedule, role: STUB.role })}{" "}
          {t("login.scheduleOpen", { when: STUB.scheduleOpens })}
        </span>
      </div>
    );
  return null;
}
