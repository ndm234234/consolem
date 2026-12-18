import { useState, type FormEvent, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { passwordRules } from "../../sections/access/checks";
import { Icon } from "../../ui/Icon";
import { Field, PasswordInput } from "./fields";
import { DOMAINS, STUB, openConsole } from "./stub";

const CODE = 6;
const nameOf = (id: string) => DOMAINS.find((d) => d.id === id)?.name ?? id;

/** Шаг после входа: заголовок, текст, поля, главная кнопка и «Назад». */
function Step({
  title,
  text,
  action,
  busy,
  onSubmit,
  onBack,
  children,
}: {
  title: string;
  text?: ReactNode;
  action: string;
  busy: boolean;
  onSubmit: () => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <form
      className="lg-form"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!busy) onSubmit();
      }}
    >
      <h2 className="lg-h2">{title}</h2>
      {text}
      {children}
      <button
        type="submit"
        className="btn pri lg-wide"
        {...(busy && { "data-loading": "", "aria-busy": true, "aria-disabled": true })}
      >
        {action}
      </button>
      <button type="button" className="lk lg-back" onClick={onBack}>
        <Icon name="chevron-left" size={14} />
        {t("common.back")}
      </button>
    </form>
  );
}
/** Заглушка ответа сервера: через миг — консоль. */
function useGo() {
  const [busy, setBusy] = useState(false);
  return {
    busy,
    go: () => {
      setBusy(true);
      setTimeout(openConsole, STUB.answerMs);
    },
  };
}

/** Второй шаг входа: код 2FA у каждого домена, который его требует. */
export function TwoFactor({ onBack }: { onBack: () => void }) {
  const t = useT();
  const { busy, go } = useGo();
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  return (
    <Step
      title={t("login.twofaTitle")}
      text={<p className="lg-p">{t("login.twofaText")}</p>}
      action={t("login.confirm")}
      busy={busy}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (STUB.twoFactor.every((id) => (codes[id] ?? "").length === CODE)) go();
      }}
    >
      {STUB.twoFactor.map((id, i) => {
        const code = codes[id] ?? "";
        const short = tried && code.length < CODE;
        return (
          <Field
            key={id}
            label={t("login.code", { name: nameOf(id) })}
            hint={i === STUB.twoFactor.length - 1 ? t("login.codeHint") : undefined}
            error={short ? t("login.codeShort") : null}
          >
            {(fid) => (
              <input
                id={fid}
                className="lg-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus={i === 0}
                aria-invalid={short}
                placeholder="000000"
                value={code}
                // Приложение показывает код с пробелом посередине
                onChange={(e) => setCodes({ ...codes, [id]: e.target.value.replace(/\D/g, "").slice(0, CODE) })}
              />
            )}
          </Field>
        );
      })}
    </Step>
  );
}

/** Срок пароля закончился: новый пароль во всех отмеченных доменах, чтобы одна пара работала везде. */
export function NewPassword({ onBack }: { onBack: () => void }) {
  const t = useT();
  const { busy, go } = useGo();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [where, setWhere] = useState(() => new Set(DOMAINS.map((d) => d.id)));
  const [tried, setTried] = useState(false);
  const rules = passwordRules(STUB.passwordPolicy, password, STUB.login);
  const good = !!password && rules.every(([, ok]) => ok);
  const differs = !!again && again !== password;
  return (
    <Step
      title={t("login.pwdTitle")}
      text={
        <div className="nt bk-warn lg-nt">
          <Icon name="key-round" size={16} />
          <span>{t("login.pwdExpired", { name: nameOf(STUB.expiredIn) })}</span>
        </div>
      }
      action={t("login.pwdSubmit")}
      busy={busy}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (good && again === password) go();
      }}
    >
      <Field label={t("login.pwdNew")} error={tried && !good ? t("access.password.bad") : null}>
        {(id) => (
          <>
            <PasswordInput
              id={id}
              autoComplete="new-password"
              autoFocus
              invalid={tried && !good}
              value={password}
              onChange={setPassword}
            />
            <div className="acc-rules lg-rules">
              {rules.map(([key, ok]) => (
                <span key={key} className={password ? (ok ? "ok" : "bad") : ""}>
                  {ok && password && <Icon name="check" size={12} />}
                  {`${ok && password ? "" : "•"} ${t(key, { n: STUB.passwordPolicy.minLength })}`}
                </span>
              ))}
            </div>
          </>
        )}
      </Field>
      <Field
        label={t("login.pwdAgain")}
        error={(tried || differs) && again !== password ? t("access.password.mismatch") : null}
      >
        {(id) => (
          <PasswordInput id={id} autoComplete="new-password" invalid={differs} value={again} onChange={setAgain} />
        )}
      </Field>
      <fieldset className="lg-doms">
        <legend>
          <span>{t("login.pwdWhere")}</span>
          <span className="lg-count">{t("login.picked", { n: where.size, m: DOMAINS.length })}</span>
        </legend>
        <ul className="lg-dlist">
          {DOMAINS.map((d) => (
            <li key={d.id}>
              <label>
                <input
                  type="checkbox"
                  checked={where.has(d.id)}
                  // Там, где срок кончился, пароль сменить нужно: без этого вход не откроется
                  disabled={d.id === STUB.expiredIn}
                  onChange={(e) => {
                    const next = new Set(where);
                    if (e.target.checked) next.add(d.id);
                    else next.delete(d.id);
                    setWhere(next);
                  }}
                />
                <span className="lg-dn">
                  <span className="lg-dname">{d.name}</span>
                  {d.id === STUB.expiredIn && <span className="tag lg-tag-warn">{t("login.pwdEnded")}</span>}
                </span>
                <span className="lg-da">{d.address}</span>
              </label>
            </li>
          ))}
        </ul>
        <p className="lg-note">{t("login.pwdWhereNote")}</p>
      </fieldset>
    </Step>
  );
}

/** Вход подтверждает второй человек: его логин и пароль. */
export function Supervisor({ onBack }: { onBack: () => void }) {
  const t = useT();
  const { busy, go } = useGo();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <Step
      title={t("login.svTitle")}
      text={
        <div className="nt lg-nt">
          <Icon name="users" size={16} />
          <span>{t("login.svText", { role: STUB.role })}</span>
        </div>
      }
      action={t("login.svSubmit")}
      busy={busy}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (login.trim() && password) go();
      }}
    >
      <Field label={t("login.svLogin")} error={tried && !login.trim() ? t("access.fillIn") : null}>
        {(id) => (
          <input
            id={id}
            type="text"
            autoComplete="off"
            autoFocus
            spellCheck={false}
            aria-invalid={tried && !login.trim()}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("login.svPassword")} error={tried && !password ? t("access.fillIn") : null}>
        {(id) => (
          <PasswordInput
            id={id}
            autoComplete="off"
            invalid={tried && !password}
            value={password}
            onChange={setPassword}
          />
        )}
      </Field>
    </Step>
  );
}
