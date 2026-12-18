import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { passwordRules } from "../../sections/access/checks";
import { Icon } from "../../ui/Icon";
import { Card } from "./Card";
import { DomainList, DomainRow } from "./Domains";
import { Field, PasswordInput } from "./fields";
import { DOMAINS, STUB, openConsole, type Domain, type Outcome } from "./stub";

const CODE = 6;
const nameOf = (id: string) => DOMAINS.find((d) => d.id === id)?.name ?? id;

/** Шаг после входа: слева заголовок, текст, поля, главная кнопка и «Назад»; справа — домены. */
function Step({
  title,
  text,
  action,
  busy,
  onSubmit,
  onBack,
  side,
  cols = 2,
  children,
}: {
  title: string;
  text?: ReactNode;
  action: string;
  busy: boolean;
  onSubmit: () => void;
  onBack: () => void;
  side: ReactNode;
  /** Один домен — одна колонка, домен под текстом шага */
  cols?: 1 | 2;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <Card
      onSubmit={() => {
        if (!busy) onSubmit();
      }}
      fields={
        <>
          <h2 className="lg-h2">{title}</h2>
          {text}
          {children}
        </>
      }
      act={
        <>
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
        </>
      }
      side={side}
      cols={cols}
    />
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
/** Ответ домена на шаге: те, что ждут шаг, — его отметка, остальные уже вошли. */
const stepOutcome = (id: string, waiting: string[], mark: Outcome): Outcome => (waiting.includes(id) ? mark : "done");

/** Второй шаг входа: код 2FA в строке каждого домена, который его требует. */
export function TwoFactor({ domains, onBack }: { domains: Domain[]; onBack: () => void }) {
  const t = useT();
  const { busy, go } = useGo();
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const waiting = STUB.twoFactor.filter((id) => domains.some((d) => d.id === id));
  const first = waiting[0];
  const solo = domains.length === 1;
  return (
    <Step
      title={t("login.twofaTitle")}
      text={
        <>
          <p className="lg-p">{t(solo ? "login.twofaOne" : "login.twofaText")}</p>
          <p className="lg-p lg-small">{t("login.codeHint")}</p>
        </>
      }
      action={t("login.confirm")}
      busy={busy}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (waiting.every((id) => (codes[id] ?? "").length === CODE)) go();
      }}
      side={
        <DomainList
          legend={solo ? t("login.domain") : t("login.domains")}
          count={solo ? null : t("login.inCount", { n: domains.length - waiting.length, m: domains.length })}
        >
          <ul className={solo ? "lg-dlist lg-solo" : "lg-dlist"}>
            {domains.map((d) => {
              const outcome = stepOutcome(d.id, waiting, "code");
              const code = codes[d.id] ?? "";
              const short = tried && code.length < CODE;
              return (
                <DomainRow key={d.id} domain={d} outcome={outcome}>
                  {outcome === "code" && (
                    <div className="lg-why">
                      <input
                        className="lg-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-label={t("login.code", { name: d.name })}
                        autoFocus={d.id === first}
                        aria-invalid={short}
                        placeholder="000000"
                        value={code}
                        onChange={(e) =>
                          setCodes({ ...codes, [d.id]: e.target.value.replace(/\D/g, "").slice(0, CODE) })
                        }
                      />
                      {short && (
                        <span className="fld-err" role="alert">
                          {t("login.codeShort")}
                        </span>
                      )}
                    </div>
                  )}
                </DomainRow>
              );
            })}
          </ul>
        </DomainList>
      }
      cols={solo ? 1 : 2}
    />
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
      side={
        <DomainList legend={t("login.pwdWhere")} count={t("login.picked", { n: where.size, m: DOMAINS.length })}>
          <ul className="lg-dlist">
            {DOMAINS.map((d) => (
              <DomainRow
                key={d.id}
                domain={d}
                outcome={d.id === STUB.expiredIn ? "expired" : null}
                check={{
                  on: where.has(d.id),
                  // Там, где срок кончился, пароль сменить нужно: без этого вход не откроется
                  disabled: d.id === STUB.expiredIn,
                  onChange: (on) => {
                    const next = new Set(where);
                    if (on) next.add(d.id);
                    else next.delete(d.id);
                    setWhere(next);
                  },
                }}
              />
            ))}
          </ul>
          <p className="lg-note">{t("login.pwdWhereNote")}</p>
        </DomainList>
      }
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
      side={
        <DomainList
          legend={t("login.domains")}
          count={t("login.inCount", { n: DOMAINS.length - STUB.supervisorIn.length, m: DOMAINS.length })}
        >
          <ul className="lg-dlist">
            {DOMAINS.map((d) => (
              <DomainRow key={d.id} domain={d} outcome={stepOutcome(d.id, STUB.supervisorIn, "confirm")} />
            ))}
          </ul>
          <p className="lg-note">{t("login.svWhere")}</p>
        </DomainList>
      }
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
