import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { uuid } from "../../core/uuid";
import { Icon } from "../../ui/Icon";
import { Card } from "./Card";
import { Domains } from "./Domains";
import { Field, PasswordInput } from "./fields";
import { STUB, domainsOf, openConsole, outcomesOf, type LoginState, type Outcomes } from "./stub";

/** Эти состояния — после попытки входа: логин уже введён */
const AFTER = new Set<LoginState>(["busy", "partial", "wrong", "wrong1", "expired"]);

interface Props {
  state: LoginState;
  /** Начать вход заново: новое окно */
  onRestart: () => void;
}
/** Логин, пароль и домены: один вход во все отмеченные домены, ответ каждого домена — в его строке. */
export function SignIn({ state, onRestart }: Props) {
  const t = useT();
  const [domains, setDomains] = useState(() => domainsOf(state));
  // Число колонок окно выбирает при открытии: домен, добавленный сейчас, не перестраивает окно
  const [cols] = useState<1 | 2>(() => (domains.length >= 2 ? 2 : 1));
  const [picked, setPicked] = useState(() => new Set(domains.map((d) => d.id)));
  const [outcomes, setOutcomes] = useState<Outcomes | null>(() => outcomesOf(state, domains));
  const [going, setGoing] = useState(state === "busy");
  const [login, setLogin] = useState(AFTER.has(state) ? STUB.login : "");
  const [password, setPassword] = useState(state === "busy" || state === "partial" ? "secret-stub" : "");
  const [address, setAddress] = useState("");
  const [remember, setRemember] = useState(false);
  const [tried, setTried] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const done = domains.filter((d) => outcomes?.[d.id] === "done" && picked.has(d.id)).length;
  const anyDone = domains.some((d) => outcomes?.[d.id] === "done");
  const fixed = going || anyDone;
  const empty = !login.trim() || !password;
  // Один домен отказал: причина — под паролем, там его исправляют
  const soloWrong = cols === 1 && domains.length === 1 && outcomes?.[domains[0]?.id ?? ""] === "wrong";
  const settle = (id: string) => {
    setOutcomes((o) => ({ ...o, [id]: "connecting" }));
    setTimeout(() => setOutcomes((o) => ({ ...o, [id]: "done" })), STUB.answerMs);
  };
  const submit = () => {
    if (going) return;
    if (anyDone) {
      if (done) openConsole();
      return;
    }
    // Адрес в поле «Добавить» без нажатия «Добавить» — тоже домен для входа
    const typed = address.trim();
    const list = typed ? [...domains, { id: uuid(), name: typed, address: typed }] : domains;
    // У единственного домена в одной колонке галочки нет: он отмечен всегда
    const on =
      cols === 1 && list.length === 1
        ? new Set(list.map((d) => d.id))
        : new Set([...picked, ...list.filter((d) => !domains.includes(d)).map((d) => d.id)]);
    if (typed) {
      setDomains(list);
      setPicked(on);
      setAddress("");
    }
    setTried(true);
    const why = list.length === 0 ? t("login.fillAddress") : on.size === 0 ? t("login.pickOne") : null;
    setListError(why);
    if (why || empty) return;
    setGoing(true);
    setOutcomes(Object.fromEntries(list.filter((d) => on.has(d.id)).map((d) => [d.id, "connecting"])));
    setTimeout(openConsole, STUB.answerMs);
  };
  return (
    <Card
      onSubmit={submit}
      fields={
        <>
          {state === "expired" && (
            <div className="nt lg-nt" role="status">
              <Icon name="clock" size={16} />
              <span>{t("login.expired", { min: STUB.idleMinutes })}</span>
            </div>
          )}
          <Field label={t("login.login")} error={tried && !login.trim() ? t("login.fillIn") : null}>
            {(id) => (
              <input
                id={id}
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                // Заглушка: окно входа и есть страница, фокус — в первое пустое поле
                autoFocus={!login}
                readOnly={fixed}
                aria-invalid={tried && !login.trim()}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
            )}
          </Field>
          <Field
            label={t("login.password")}
            error={
              tried && !password
                ? t("login.fillIn")
                : soloWrong
                  ? t("login.why.wrong", { n: STUB.attemptsLeft, min: STUB.lockMinutes })
                  : null
            }
          >
            {(id) => (
              <PasswordInput
                id={id}
                autoComplete="current-password"
                autoFocus={!!login && !password}
                readOnly={fixed}
                invalid={state === "wrong" || state === "wrong1" || (tried && !password)}
                value={password}
                onChange={setPassword}
              />
            )}
          </Field>
        </>
      }
      act={
        <>
          {!anyDone && (
            <label className="lg-chk">
              <input
                type="checkbox"
                checked={remember}
                disabled={going}
                onChange={(e) => setRemember(e.target.checked)}
              />
              {t("login.remember")}
            </label>
          )}
          {/* Своя кнопка, а не Button: Enter в поле отправляет форму только кнопкой type="submit" */}
          <button
            type="submit"
            className="btn pri lg-wide"
            disabled={anyDone && !done}
            title={anyDone && !done ? t("login.pickOne") : undefined}
            {...(going && { "data-loading": "", "aria-busy": true, "aria-disabled": true })}
          >
            {anyDone ? t("login.openN", { n: done }) : t("login.submit")}
          </button>
          {anyDone && (
            <button type="button" className="lk lg-back" onClick={onRestart}>
              <Icon name="rotate-ccw" size={14} />
              {t("login.again")}
            </button>
          )}
        </>
      }
      side={
        <Domains
          domains={domains}
          picked={picked}
          outcomes={outcomes}
          going={going}
          cols={cols}
          address={address}
          error={listError}
          onAddress={(a) => {
            setAddress(a);
            if (a.trim() && !domains.length) setListError(null);
          }}
          onPick={(next) => {
            setPicked(next);
            if (next.size) setListError(null);
          }}
          onAdd={(d) => {
            setDomains([...domains, d]);
            setPicked(new Set([...picked, d.id]));
            setListError(null);
          }}
          onRemove={(id) => {
            setDomains(domains.filter((d) => d.id !== id));
            const next = new Set(picked);
            next.delete(id);
            setPicked(next);
          }}
          onEdit={(id, a) => {
            const next = { id: uuid(), name: a, address: a };
            setDomains(domains.map((d) => (d.id === id ? next : d)));
            setPicked(new Set([...[...picked].filter((x) => x !== id), next.id]));
          }}
          onEnter={settle}
        />
      }
      cols={cols}
      sideFirst
    />
  );
}
