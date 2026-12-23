import { useState, type ReactNode } from "react";
import type { SignInPasswordPolicy, SignInStep } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { passwordRules } from "../../sections/access/checks";
import { Icon } from "../../ui/Icon";
import type { Answers } from "./answer";
import { Card } from "./Card";
import { DomainList, DomainRow } from "./Domains";
import { Field, PasswordInput } from "./fields";
import type { Domain } from "./memory";

const CODE = 6;

/** Шаг одной попытки входа: домены попытки, их ответы и запросы шага. */
interface StepProps {
  /** Домены попытки, в порядке запроса */
  rows: Domain[];
  answers: Answers;
  /** Ждём ответа сервера */
  busy: boolean;
  /** Отказ сервера на шаг */
  error: string | null;
  /** Запросы шага — по очереди */
  onSteps: (bodies: SignInStep[]) => void;
  /** Назад: начать вход заново */
  onBack: () => void;
}

/** Шаг после входа: слева заголовок, текст, поля, главная кнопка и «Назад»; справа — домены. */
function Step({
  title,
  text,
  action,
  busy,
  error,
  onSubmit,
  onBack,
  side,
  children,
}: {
  title: string;
  text?: ReactNode;
  action: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onBack: () => void;
  side: ReactNode;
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
          {error && (
            <div className="fld-err" role="alert">
              {error}
            </div>
          )}
          <button
            type="submit"
            className="btn pri lg-wide"
            {...(busy && { "data-loading": "", "aria-busy": true, "aria-disabled": true })}
          >
            {action}
          </button>
          <button type="button" className="lk lg-back" disabled={busy} onClick={onBack}>
            <Icon name="chevron-left" size={14} />
            {t("common.back")}
          </button>
        </>
      }
      side={side}
    />
  );
}
const outcomeOf = (answers: Answers, d: Domain) => answers[d.id]?.outcome ?? null;
const doneCount = (rows: Domain[], answers: Answers) => rows.filter((d) => outcomeOf(answers, d) === "done").length;

/** Второй шаг входа: код 2FA в строке каждого домена, который его требует. */
export function TwoFactor({ rows, answers, busy, error, onSteps, onBack }: StepProps) {
  const t = useT();
  const [codes, setCodes] = useState<Record<string, string>>({});
  // Коды, которые сервер уже видел: неверный код виден, пока его не изменили
  const [sent, setSent] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const waiting = rows.filter((d) => outcomeOf(answers, d) === "code");
  const first = waiting[0]?.id;
  const solo = rows.length === 1;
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
      error={error}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (!waiting.every((d) => (codes[d.id] ?? "").length === CODE)) return;
        setSent(codes);
        onSteps(waiting.map((d) => ({ kind: "code", addresses: [d.address], code: codes[d.id] ?? "" })));
      }}
      side={
        <DomainList
          legend={solo ? t("login.domain") : t("login.domains")}
          count={solo ? null : t("login.inCount", { n: doneCount(rows, answers), m: rows.length })}
        >
          <ul className={solo ? "lg-dlist lg-solo" : "lg-dlist"}>
            {rows.map((d) => {
              const outcome = outcomeOf(answers, d);
              const code = codes[d.id] ?? "";
              const short = tried && code.length < CODE;
              const wrong = !short && answers[d.id]?.reason === "wrongCode" && sent[d.id] === code;
              return (
                <DomainRow key={d.id} domain={d} outcome={outcome}>
                  {outcome === "code" && (
                    <div className="lg-why">
                      <input
                        className="lg-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-label={t("login.code", { name: d.name ?? d.address })}
                        autoFocus={d.id === first}
                        aria-invalid={short || wrong}
                        placeholder="000000"
                        value={code}
                        onChange={(e) =>
                          setCodes({ ...codes, [d.id]: e.target.value.replace(/\D/g, "").slice(0, CODE) })
                        }
                      />
                      {(short || wrong) && (
                        <span className="fld-err" role="alert">
                          {t(short ? "login.codeShort" : "login.codeWrong")}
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
    />
  );
}

/** Строже из правил нескольких доменов: новый пароль подходит ко всем. */
function strictest(list: SignInPasswordPolicy[]): SignInPasswordPolicy | null {
  if (!list.length) return null;
  return {
    minLength: Math.max(...list.map((p) => p.minLength)),
    letter: list.some((p) => p.letter),
    digit: list.some((p) => p.digit),
    notLogin: list.some((p) => p.notLogin),
  };
}

/** Срок пароля закончился: новый пароль в доменах, которые его требуют, и в отмеченных вошедших. */
export function NewPassword({
  rows,
  answers,
  busy,
  error,
  onSteps,
  onBack,
  login,
  others,
}: StepProps & { login: string; others: ReadonlySet<string> }) {
  const t = useT();
  const expired = rows.filter((d) => outcomeOf(answers, d) === "expired");
  // Сменить пароль можно и там, где вход уже есть: одна пара снова подходит ко всем доменам. Домен, вошедший своим
  // логином («Другой логин и пароль»), не предлагаем: новый пароль меняется у логина домена, а не у этого
  const where = rows.filter(
    (d) => outcomeOf(answers, d) === "expired" || (outcomeOf(answers, d) === "done" && !others.has(d.id)),
  );
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [picked, setPicked] = useState(() => new Set(where.map((d) => d.id)));
  const [tried, setTried] = useState(false);
  const policy = strictest(expired.flatMap((d) => answers[d.id]?.passwordPolicy ?? []));
  const rules = policy ? passwordRules(policy, password, login) : [];
  const good = !!password && rules.every(([, ok]) => ok);
  const differs = !!again && again !== password;
  const must = expired.length === 1 && answers[expired[0]?.id ?? ""]?.reason === "mustChange";
  const name = expired[0]?.name ?? expired[0]?.address ?? "";
  return (
    <Step
      title={t("login.pwdTitle")}
      text={
        <div className="nt bk-warn lg-nt">
          <Icon name="key-round" size={16} />
          <span>
            {expired.length > 1
              ? t("login.pwdExpiredMany", { n: expired.length })
              : t(must ? "login.pwdMust" : "login.pwdExpired", { name })}
          </span>
        </div>
      }
      action={t("login.pwdSubmit")}
      busy={busy}
      error={error}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (!good || again !== password) return;
        const to = where.filter((d) => picked.has(d.id) || outcomeOf(answers, d) === "expired");
        onSteps([{ kind: "newPassword", addresses: to.map((d) => d.address), newPassword: password }]);
      }}
      side={
        <DomainList legend={t("login.pwdWhere")} count={t("login.picked", { n: picked.size, m: where.length })}>
          <ul className="lg-dlist">
            {where.map((d) => {
              const outcome = outcomeOf(answers, d);
              return (
                <DomainRow
                  key={d.id}
                  domain={d}
                  outcome={outcome === "expired" ? "expired" : null}
                  check={{
                    on: picked.has(d.id),
                    // Там, где срок кончился, пароль сменить нужно: без этого вход не откроется
                    disabled: outcome === "expired",
                    onChange: (on) => {
                      const next = new Set(picked);
                      if (on) next.add(d.id);
                      else next.delete(d.id);
                      setPicked(next);
                    },
                  }}
                />
              );
            })}
          </ul>
          <p className="lg-note">{t("login.pwdWhereNote")}</p>
        </DomainList>
      }
    >
      <Field label={t("login.pwdNew")} error={tried && !good ? t("access.password.bad") : null}>
        {(id, about) => (
          <>
            <PasswordInput
              id={id}
              describedBy={about}
              autoComplete="new-password"
              autoFocus
              invalid={tried && !good}
              value={password}
              onChange={setPassword}
            />
            {policy && (
              <div className="acc-rules lg-rules">
                {rules.map(([key, ok]) => (
                  <span key={key} className={password ? (ok ? "ok" : "bad") : ""}>
                    {ok && password && <Icon name="check" size={12} />}
                    {`${ok && password ? "" : "•"} ${t(key, { n: policy.minLength })}`}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </Field>
      <Field
        label={t("login.pwdAgain")}
        error={(tried || differs) && again !== password ? t("access.password.mismatch") : null}
      >
        {(id, about) => (
          <PasswordInput
            id={id}
            describedBy={about}
            autoComplete="new-password"
            invalid={differs}
            value={again}
            onChange={setAgain}
          />
        )}
      </Field>
    </Step>
  );
}

/** Вход подтверждает второй человек: его логин и пароль. */
export function Supervisor({ rows, answers, busy, error, onSteps, onBack }: StepProps) {
  const t = useT();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const waiting = rows.filter((d) => outcomeOf(answers, d) === "confirm");
  // Сервер не принял этого человека: показываем, пока логин тот же
  const [sentLogin, setSentLogin] = useState<string | null>(null);
  const rejected = waiting.some((d) => answers[d.id]?.reason === "supervisorRejected") && sentLogin === login.trim();
  return (
    <Step
      title={t("login.svTitle")}
      text={
        <div className="nt lg-nt">
          <Icon name="users" size={16} />
          <span>{t("login.svText")}</span>
        </div>
      }
      action={t("login.svSubmit")}
      busy={busy}
      error={error}
      onBack={onBack}
      onSubmit={() => {
        setTried(true);
        if (!login.trim() || !password) return;
        setSentLogin(login.trim());
        onSteps([{ kind: "supervisor", addresses: waiting.map((d) => d.address), login: login.trim(), password }]);
      }}
      side={
        <DomainList
          legend={t("login.domains")}
          count={t("login.inCount", { n: doneCount(rows, answers), m: rows.length })}
        >
          <ul className="lg-dlist">
            {rows.map((d) => (
              <DomainRow key={d.id} domain={d} outcome={outcomeOf(answers, d)} />
            ))}
          </ul>
          <p className="lg-note">{t("login.svWhere")}</p>
        </DomainList>
      }
    >
      <Field
        label={t("login.svLogin")}
        error={tried && !login.trim() ? t("access.fillIn") : rejected ? t("login.svRejected") : null}
      >
        {(id, about) => (
          <input
            id={id}
            aria-describedby={about}
            type="text"
            autoComplete="off"
            autoFocus
            spellCheck={false}
            aria-invalid={(tried && !login.trim()) || rejected}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("login.svPassword")} error={tried && !password ? t("access.fillIn") : null}>
        {(id, about) => (
          <PasswordInput
            id={id}
            describedBy={about}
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
