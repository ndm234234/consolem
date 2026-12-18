import { useId, useState } from "react";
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
    <fieldset className="lg-doms">
      <legend>
        <span>{t("login.domains")}</span>
        {!first && <span className="lg-count">{count}</span>}
      </legend>
      {first && <p className="lg-p lg-small">{t("login.firstNote")}</p>}
      {!first && (
        <ul className="lg-dlist">
          {domains.map((d) => (
            <Row
              key={d.id}
              domain={d}
              on={picked.has(d.id)}
              outcome={outcomes?.[d.id] ?? null}
              going={going}
              removable={!outcomes && !going}
              other={anyDone}
              onPick={(on) => {
                const next = new Set(picked);
                if (on) next.add(d.id);
                else next.delete(d.id);
                p.onPick(next);
              }}
              onRemove={() => p.onRemove(d.id)}
              onEnter={() => p.onEnter(d.id)}
            />
          ))}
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
    </fieldset>
  );
}

const ICONS: Record<Exclude<Outcome, "connecting">, IconName> = {
  done: "circle-check",
  wrong: "circle-x",
  noAnswer: "unplug",
  locked: "lock",
  schedule: "calendar-days",
};
interface RowProps {
  domain: Domain;
  on: boolean;
  outcome: Outcome | null;
  going: boolean;
  removable: boolean;
  /** Свой логин и пароль у домена с отказом: только когда другие домены пару приняли */
  other: boolean;
  onPick: (on: boolean) => void;
  onRemove: () => void;
  onEnter: () => void;
}
function Row({ domain, on, outcome, going, removable, other, onPick, onRemove, onEnter }: RowProps) {
  const t = useT();
  const id = useId();
  // Другие домены вход приняли: домен без входа консоль не откроет, его галочка ничего не решает
  const off = other && outcome !== null && outcome !== "done" && outcome !== "connecting";
  return (
    <li className={outcome ? `lg-row lg-o-${outcome}` : "lg-row"}>
      <input
        id={id}
        type="checkbox"
        checked={on && !off}
        disabled={going || off}
        onChange={(e) => onPick(e.target.checked)}
      />
      <label htmlFor={id} className="lg-rmain">
        <span className="lg-dname" title={domain.name}>
          {domain.name}
        </span>
        <span className="lg-da">{domain.address}</span>
      </label>
      {outcome === "connecting" ? <Connecting /> : outcome && <Status outcome={outcome} />}
      {removable && (
        <button
          type="button"
          className="lg-x"
          aria-label={t("login.remove")}
          title={t("login.remove")}
          onClick={onRemove}
        >
          <Icon name="x" size={14} />
        </button>
      )}
      {outcome && outcome !== "done" && outcome !== "connecting" && (
        <Why outcome={outcome} other={other} onEnter={onEnter} />
      )}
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
  }[outcome];
  return (
    <span className="lg-st">
      <Icon name={ICONS[outcome]} size={14} />
      {text}
    </span>
  );
}

/** Почему домен не принял вход и что сделать. */
function Why({
  outcome,
  other,
  onEnter,
}: {
  outcome: "wrong" | "noAnswer" | "locked" | "schedule";
  other: boolean;
  onEnter: () => void;
}) {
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
