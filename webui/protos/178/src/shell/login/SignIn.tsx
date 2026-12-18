import { useState } from "react";
import type { SignInInfo } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import type { Answers } from "./answer";
import { Card } from "./Card";
import { Domains, useWrongText } from "./Domains";
import { Field, PasswordInput } from "./fields";
import { keyOf, type Domain } from "./memory";
import { openConsole } from "./state";

/** Что человек ввёл: домены, логин и пароль */
export interface Form {
  domains: Domain[];
  /** Отмеченные домены: ключи адресов */
  picked: Set<string>;
  login: string;
  password: string;
  remember: boolean;
}
export interface Credentials {
  login: string;
  password: string;
}
interface Props {
  form: Form;
  onForm: (f: Form) => void;
  /** Ответы доменов; null — попытки ещё не было */
  answers: Answers | null;
  /** Идёт вход во все отмеченные домены */
  going: boolean;
  /** Что умеет вход; null — ещё не прочитано */
  info: SignInInfo | null;
  /** Сессия кончилась: строка над полями */
  ended: boolean;
  /** Отказ сервера на вход */
  error: string | null;
  onSubmit: (list: Domain[], on: Set<string>) => void;
  /** Войти в один домен ещё раз: та же пара или своя */
  onRetry: (id: string, own?: Credentials) => void;
  /** Начать вход заново */
  onRestart: () => void;
}
/** Логин, пароль и домены: один вход во все отмеченные домены, ответ каждого домена — в его строке. */
export function SignIn({ form, onForm, answers, going, info, ended, error, onSubmit, onRetry, onRestart }: Props) {
  const t = useT();
  const wrongText = useWrongText();
  const { domains, picked, login, password } = form;
  const set = (patch: Partial<Form>) => onForm({ ...form, ...patch });
  // Число колонок окно выбирает при открытии: домен, добавленный сейчас, не перестраивает окно
  const [cols] = useState<1 | 2>(() => (domains.length >= 2 ? 2 : 1));
  const [address, setAddress] = useState("");
  const [tried, setTried] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const outcome = (d: Domain) => answers?.[d.id]?.outcome;
  const done = domains.filter((d) => outcome(d) === "done" && picked.has(d.id)).length;
  const anyDone = domains.some((d) => outcome(d) === "done");
  const anyWrong = domains.some((d) => outcome(d) === "wrong");
  const fixed = going || anyDone;
  const empty = !login.trim() || !password;
  const max = info?.domainsMax ?? null;
  // Один домен отказал: причина — под паролем, там его исправляют
  const only = cols === 1 && domains.length === 1 ? domains[0] : undefined;
  const soloWrong = only && answers?.[only.id]?.outcome === "wrong" ? answers[only.id] : undefined;
  const submit = () => {
    if (going) return;
    if (anyDone) {
      if (done) openConsole();
      return;
    }
    // Адрес в поле «Добавить» без нажатия «Добавить» — тоже домен для входа
    const typed = address.trim();
    const fresh = typed && !domains.some((d) => d.id === keyOf(typed));
    const list = fresh ? [...domains, { id: keyOf(typed), address: typed }] : domains;
    // У единственного домена в одной колонке галочки нет: он отмечен всегда
    const on =
      cols === 1 && list.length === 1
        ? new Set(list.map((d) => d.id))
        : new Set([...picked, ...(typed ? [keyOf(typed)] : [])]);
    if (typed) {
      set({ domains: list, picked: on });
      setAddress("");
    }
    setTried(true);
    const why =
      list.length === 0
        ? t("login.fillAddress")
        : on.size === 0
          ? t("login.pickOne")
          : max !== null && on.size > max
            ? t("login.err.limit", { max })
            : null;
    setListError(why);
    if (why || empty) return;
    onSubmit(list, on);
  };
  return (
    <Card
      onSubmit={submit}
      fields={
        <>
          {ended && (
            <div className="nt lg-nt" role="status">
              <Icon name="clock" size={16} />
              <span>{t("login.expired")}</span>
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
                // Окно входа и есть страница: фокус — в первое пустое поле
                autoFocus={!login}
                readOnly={fixed}
                aria-invalid={tried && !login.trim()}
                value={login}
                onChange={(e) => set({ login: e.target.value })}
              />
            )}
          </Field>
          <Field
            label={t("login.password")}
            error={tried && !password ? t("login.fillIn") : soloWrong ? wrongText(soloWrong) : null}
          >
            {(id) => (
              <PasswordInput
                id={id}
                autoComplete="current-password"
                autoFocus={!!login && !password}
                readOnly={fixed}
                invalid={(anyWrong && !anyDone) || (tried && !password)}
                value={password}
                onChange={(p) => set({ password: p })}
              />
            )}
          </Field>
        </>
      }
      act={
        <>
          {!anyDone && info?.rememberMe && (
            <label className="lg-chk">
              <input
                type="checkbox"
                checked={form.remember}
                disabled={going}
                onChange={(e) => set({ remember: e.target.checked })}
              />
              {t("login.remember")}
            </label>
          )}
          {error && (
            <div className="fld-err" role="alert">
              {error}
            </div>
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
          answers={answers}
          going={going}
          cols={cols}
          probe={!!info?.probe}
          address={address}
          error={listError}
          onAddress={(a) => {
            setAddress(a);
            if (a.trim() && !domains.length) setListError(null);
          }}
          onPick={(next) => {
            set({ picked: next });
            if (next.size) setListError(null);
          }}
          onAdd={(d) => {
            set({ domains: [...domains, d], picked: new Set([...picked, d.id]) });
            setListError(null);
          }}
          onRemove={(id) => {
            const next = new Set(picked);
            next.delete(id);
            set({ domains: domains.filter((d) => d.id !== id), picked: next });
          }}
          onEdit={(id, a) => {
            const next = { id: keyOf(a), address: a };
            set({
              domains: domains.map((d) => (d.id === id ? next : d)),
              picked: new Set([...[...picked].filter((x) => x !== id), next.id]),
            });
          }}
          onRetry={onRetry}
        />
      }
      cols={cols}
      sideFirst
    />
  );
}
