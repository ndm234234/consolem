import { useId, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { uuid } from "../../core/uuid";
import { Icon, type IconName } from "../../ui/Icon";
import { Connecting, Field, PasswordInput } from "./fields";
import { STUB, type Domain, type Outcome, type Outcomes } from "./stub";

interface Props {
  domains: Domain[];
  picked: Set<string>;
  /** Ответы доменов после попытки входа; null — попытки ещё не было */
  outcomes: Outcomes | null;
  /** Идёт вход во все домены: список не меняется */
  going: boolean;
  /** Адрес в поле «Добавить»: его берёт и «Войти» */
  address: string;
  error: string | null;
  onAddress: (a: string) => void;
  onPick: (picked: Set<string>) => void;
  onAdd: (d: Domain) => void;
  onRemove: (id: string) => void;
  /** Войти в один домен ещё раз: повтор или свой логин и пароль */
  onEnter: (id: string) => void;
}
/** Домены, в которые консоль войдёт с этим логином и паролем, и как ответил каждый. */
export function Domains(p: Props) {
  const t = useT();
  const { domains, picked, outcomes, going } = p;
  const first = domains.length === 0;
  const [adding, setAdding] = useState(first);
  const anyDone = domains.some((d) => outcomes?.[d.id] === "done");
  const add = () => {
    const a = p.address.trim();
    if (!a) return;
    p.onAdd({ id: uuid(), name: a, address: a });
    p.onAddress("");
    setAdding(false);
  };
  const count = outcomes
    ? t("login.inCount", { n: domains.filter((d) => outcomes[d.id] === "done").length, m: domains.length })
    : t("login.picked", { n: domains.filter((d) => picked.has(d.id)).length, m: domains.length });
  return (
    <DomainList legend={t("login.domains")} count={first ? null : count}>
      {first && <p className="lg-p lg-small">{t("login.firstNote")}</p>}
      {!first && (
        <ul className="lg-dlist">
          {domains.map((d) => {
            const outcome = outcomes?.[d.id] ?? null;
            // Другие домены вход приняли: домен без входа консоль не откроет, его галочка ничего не решает
            const off = anyDone && outcome !== null && outcome !== "done" && outcome !== "connecting";
            return (
              <DomainRow
                key={d.id}
                domain={d}
                outcome={outcome}
                check={{
                  on: picked.has(d.id) && !off,
                  disabled: going || off,
                  onChange: (on) => {
                    const next = new Set(picked);
                    if (on) next.add(d.id);
                    else next.delete(d.id);
                    p.onPick(next);
                  },
                }}
                {...(!outcomes && !going && { onRemove: () => p.onRemove(d.id) })}
              >
                {outcome && <Why outcome={outcome} other={anyDone} onEnter={() => p.onEnter(d.id)} />}
              </DomainRow>
            );
          })}
        </ul>
      )}
      {!outcomes &&
        (adding ? (
          <div className="lg-add">
            <Field label={t("login.address")} hint={t("login.addressHint")}>
              {(id) => (
                <input
                  id={id}
                  type="text"
                  autoFocus={!first}
                  spellCheck={false}
                  autoCapitalize="none"
                  readOnly={going}
                  value={p.address}
                  onChange={(e) => p.onAddress(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !first) {
                      e.preventDefault();
                      add();
                    }
                    if (e.key === "Escape" && !first) setAdding(false);
                  }}
                />
              )}
            </Field>
            {!first && (
              <button type="button" className="btn s" disabled={!p.address.trim()} onClick={add}>
                {t("login.addDo")}
              </button>
            )}
          </div>
        ) : (
          !going && (
            <button type="button" className="lk lg-addlk" onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} />
              {t("login.add")}
            </button>
          )
        ))}
      <div className="fld-err" role="alert">
        {p.error}
      </div>
      {!first && (
        <p className="lg-note">
          {anyDone && domains.some((d) => outcomes?.[d.id] !== "done")
            ? t("login.partialNote")
            : t("login.domainsNote")}
        </p>
      )}
    </DomainList>
  );
}

/** Рамка списка доменов: заголовок со счётчиком и содержимое. */
export function DomainList({ legend, count, children }: { legend: string; count: string | null; children: ReactNode }) {
  return (
    <fieldset className="lg-doms">
      <legend>
        <span>{legend}</span>
        {count && <span className="lg-count">{count}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

const ICONS: Record<Exclude<Outcome, "connecting">, IconName> = {
  done: "circle-check",
  wrong: "circle-x",
  noAnswer: "unplug",
  locked: "lock",
  schedule: "calendar-days",
  code: "shield-check",
  confirm: "users",
  expired: "key-round",
};
interface RowProps {
  domain: Domain;
  outcome: Outcome | null;
  /** Галочка строки; без неё строка только показывает ответ домена */
  check?: { on: boolean; disabled: boolean; onChange: (on: boolean) => void };
  onRemove?: () => void;
  /** Под именем: почему нет входа и что сделать */
  children?: ReactNode;
}
/** Строка домена: галочка, имя и адрес, ответ домена, «Убрать»; ниже — что сделать. */
export function DomainRow({ domain, outcome, check, onRemove, children }: RowProps) {
  const t = useT();
  const id = useId();
  const name = (
    <>
      <span className="lg-dname" title={domain.name}>
        {domain.name}
      </span>
      <span className="lg-da">{domain.address}</span>
    </>
  );
  return (
    <li className={`lg-row${check ? "" : " lg-ro"}${outcome ? ` lg-o-${outcome}` : ""}`}>
      {check && (
        <input
          id={id}
          type="checkbox"
          checked={check.on}
          disabled={check.disabled}
          onChange={(e) => check.onChange(e.target.checked)}
        />
      )}
      {check ? (
        <label htmlFor={id} className="lg-rmain">
          {name}
        </label>
      ) : (
        <span className="lg-rmain">{name}</span>
      )}
      {outcome === "connecting" ? <Connecting /> : outcome ? <Status outcome={outcome} /> : <span />}
      {onRemove ? (
        <button
          type="button"
          className="lg-x"
          aria-label={t("login.remove")}
          title={t("login.remove")}
          onClick={onRemove}
        >
          <Icon name="x" size={14} />
        </button>
      ) : (
        <span />
      )}
      {children}
    </li>
  );
}

function Status({ outcome }: { outcome: Exclude<Outcome, "connecting"> }) {
  const t = useT();
  const text = {
    done: t("login.st.done"),
    wrong: t("login.st.wrong"),
    noAnswer: t("login.st.noAnswer"),
    locked: t("login.st.locked"),
    schedule: t("login.st.schedule"),
    code: t("login.st.code"),
    confirm: t("login.st.confirm"),
    expired: t("login.st.expired"),
  }[outcome];
  return (
    <span className="lg-st">
      <Icon name={ICONS[outcome]} size={14} />
      {text}
    </span>
  );
}

/** Почему домен не принял вход и что сделать. */
function Why({ outcome, other, onEnter }: { outcome: Outcome; other: boolean; onEnter: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [login, setLogin] = useState(STUB.login);
  const [password, setPassword] = useState("");
  if (outcome === "noAnswer")
    return (
      <div className="lg-why lg-why-line">
        <span>{t("login.why.noAnswer")}</span>
        <button type="button" className="btn s" onClick={onEnter}>
          {t("common.retry")}
        </button>
      </div>
    );
  if (outcome === "locked")
    return <div className="lg-why">{t("login.why.locked", { time: STUB.lockedUntil, n: STUB.fails })}</div>;
  if (outcome === "schedule")
    return (
      <div className="lg-why">
        {t("login.why.schedule", { schedule: STUB.schedule, role: STUB.role, when: STUB.scheduleOpens })}
      </div>
    );
  if (outcome !== "wrong") return null;
  return (
    <div className="lg-why">
      <span>{t("login.why.wrong", { n: STUB.attemptsLeft, min: STUB.lockMinutes })}</span>
      {other && !open && (
        <button type="button" className="lk lg-other" onClick={() => setOpen(true)}>
          {t("login.other")}
        </button>
      )}
      {open && (
        <div className="lg-own">
          <div className="lg-two">
            <Field label={t("login.login")}>
              {(id) => (
                <input
                  id={id}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                />
              )}
            </Field>
            <Field label={t("login.password")}>
              {(id) => <PasswordInput id={id} autoComplete="off" autoFocus value={password} onChange={setPassword} />}
            </Field>
          </div>
          <button type="button" className="btn s" disabled={!login.trim() || !password} onClick={onEnter}>
            {t("login.enter")}
          </button>
        </div>
      )}
    </div>
  );
}
