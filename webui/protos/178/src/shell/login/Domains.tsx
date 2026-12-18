import { useEffect, useId, useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { uuid } from "../../core/uuid";
import { Icon, type IconName } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { Connecting, Field, PasswordInput } from "./fields";
import { SEARCH_MIN, STUB, UNREACHABLE, type Domain, type Outcome, type Outcomes } from "./stub";

/** Ответ домена на проверку до входа */
type Reach = "up" | "down";

interface Props {
  domains: Domain[];
  picked: Set<string>;
  /** Ответы доменов после попытки входа; null — попытки ещё не было */
  outcomes: Outcomes | null;
  /** Идёт вход во все домены: список не меняется */
  going: boolean;
  /** Одна колонка: один домен — карточка без галочки, доменов нет — поле адреса */
  cols: 1 | 2;
  /** Адрес в поле адреса: его берёт и «Войти» */
  address: string;
  error: string | null;
  onAddress: (a: string) => void;
  onPick: (picked: Set<string>) => void;
  onAdd: (d: Domain) => void;
  onRemove: (id: string) => void;
  /** Новый адрес домена: это другой сервер, его имя консоль узнает после входа */
  onEdit: (id: string, address: string) => void;
  /** Войти в один домен ещё раз: повтор или свой логин и пароль */
  onEnter: (id: string) => void;
}
/** Домены, в которые консоль войдёт с этим логином и паролем, и как ответил каждый. */
export function Domains(p: Props) {
  const t = useT();
  const { domains, picked, outcomes, going, cols } = p;
  const empty = domains.length === 0;
  const solo = cols === 1 && domains.length === 1;
  const few = cols === 1 && domains.length <= 1;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const anyDone = domains.some((d) => outcomes?.[d.id] === "done");
  const add = (keepOpen: boolean) => {
    const a = p.address.trim();
    if (!a) return;
    p.onAdd({ id: uuid(), name: a, address: a });
    p.onAddress("");
    setAdding(keepOpen);
  };
  const [q, setQ] = useState("");
  const shown = domains.filter((d) => matches(q, d.name, d.address));
  // Заглушка проверки до входа: домен без ответа пока «Проверка…», ответ приходит через миг
  const [reach, setReach] = useState<Record<string, Reach>>({});
  useEffect(() => {
    const ask = domains.filter((d) => !reach[d.id]);
    if (!ask.length) return;
    const timer = setTimeout(
      () =>
        setReach((r) => ({
          ...r,
          ...Object.fromEntries(ask.map((d) => [d.id, UNREACHABLE.includes(d.id) ? "down" : "up"])),
        })),
      STUB.checkMs,
    );
    return () => clearTimeout(timer);
  }, [domains, reach]);
  const count = outcomes
    ? t("login.inCount", { n: domains.filter((d) => outcomes[d.id] === "done").length, m: domains.length })
    : t("login.picked", { n: domains.filter((d) => picked.has(d.id)).length, m: domains.length });
  const reachOf = (d: Domain) => (outcomes ? null : (reach[d.id] ?? "checking"));
  const one = domains[0];
  return (
    <DomainList
      legend={empty ? null : few ? t("login.domain") : t("login.domains")}
      count={few ? null : count}
      action={
        solo &&
        !outcomes &&
        !going &&
        !editing &&
        !adding && (
          <button type="button" className="lk lg-chg" onClick={() => setEditing(true)}>
            {t("login.change")}
          </button>
        )
      }
    >
      {domains.length >= SEARCH_MIN && (
        // Enter в поиске не отправляет форму входа
        <div
          className="lg-search"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        >
          <SearchBox value={q} placeholder={t("login.search")} onChange={setQ} />
        </div>
      )}
      {empty && (
        // Первый вход: адрес — обычное поле формы, его берёт «Войти»
        <>
          <Field label={t("login.address")} hint={t("login.firstHint")} error={p.error}>
            {(id) => (
              <input
                id={id}
                type="text"
                autoFocus
                spellCheck={false}
                autoCapitalize="none"
                readOnly={going}
                aria-invalid={!!p.error}
                value={p.address}
                onChange={(e) => p.onAddress(e.target.value)}
              />
            )}
          </Field>
          <button type="button" className="btn s lg-addbtn" disabled={!p.address.trim()} onClick={() => add(true)}>
            <Icon name="plus" size={14} />
            {t("login.addMore")}
          </button>
        </>
      )}
      {solo && one && !editing && (
        <ul className="lg-dlist lg-solo">
          <DomainRow
            domain={one}
            outcome={outcomes?.[one.id] ?? null}
            reach={reachOf(one)}
            sub={STUB.lastIn[one.id] && t("login.lastIn", { when: STUB.lastIn[one.id] })}
          >
            {/* Отказ одного домена — под паролем: там его исправляют */}
            {outcomes?.[one.id] && outcomes[one.id] !== "wrong" && (
              <Why outcome={outcomes[one.id] ?? "done"} other={false} onEnter={() => p.onEnter(one.id)} />
            )}
          </DomainRow>
        </ul>
      )}
      {solo && one && editing && (
        <EditAddress
          initial={one.address}
          onSave={(a) => {
            p.onEdit(one.id, a);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}
      {!empty && !solo && (
        <ul className="lg-dlist">
          {shown.map((d) => {
            const outcome = outcomes?.[d.id] ?? null;
            // Другие домены вход приняли: домен без входа консоль не откроет, его галочка ничего не решает
            const off = anyDone && outcome !== null && outcome !== "done" && outcome !== "connecting";
            return (
              <DomainRow
                key={d.id}
                domain={d}
                outcome={outcome}
                q={q}
                reach={reachOf(d)}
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
      {q && (
        <div className="lg-shown">
          <FormattedMessage
            id="contents.shown"
            values={{ n: shown.length, total: domains.length, b: (x) => <b>{x}</b> }}
          />
        </div>
      )}
      {!empty &&
        !outcomes &&
        !going &&
        !editing &&
        (adding ? (
          <AddressRow
            value={p.address}
            action={t("login.addDo")}
            onChange={p.onAddress}
            onDo={() => add(false)}
            onCancel={() => {
              p.onAddress("");
              setAdding(false);
            }}
          />
        ) : (
          <button type="button" className="btn s lg-addbtn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} />
            {t("login.add")}
          </button>
        ))}
      {!empty && !solo && (
        <>
          <div className="fld-err" role="alert">
            {p.error}
          </div>
          <p className="lg-note">
            {anyDone && domains.some((d) => outcomes?.[d.id] !== "done")
              ? t("login.partialNote")
              : t("login.domainsNote")}
          </p>
        </>
      )}
    </DomainList>
  );
}

/** Поле адреса с действием и «Отмена»: Enter — действие, Esc — отмена. */
function AddressRow({
  value,
  action,
  onChange,
  onDo,
  onCancel,
}: {
  value: string;
  action: string;
  onChange: (v: string) => void;
  onDo: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <div className="lg-add">
      <Field label={t("login.address")} hint={t("login.addressHint")}>
        {(id) => (
          <input
            id={id}
            type="text"
            autoFocus
            spellCheck={false}
            autoCapitalize="none"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (value.trim()) onDo();
              }
              if (e.key === "Escape") onCancel();
            }}
          />
        )}
      </Field>
      <div className="lg-addact">
        <button type="button" className="btn s" disabled={!value.trim()} onClick={onDo}>
          {action}
        </button>
        <button type="button" className="lk" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}

/** Новый адрес единственного домена — на месте карточки. */
function EditAddress({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (a: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [value, setValue] = useState(initial);
  return (
    <AddressRow
      value={value}
      action={t("login.save")}
      onChange={setValue}
      onDo={() => onSave(value.trim())}
      onCancel={onCancel}
    />
  );
}

/** Рамка списка доменов: заголовок со счётчиком или действием и содержимое. */
export function DomainList({
  legend,
  count,
  action,
  children,
}: {
  /** Без заголовка: поле адреса подписано само */
  legend: string | null;
  count: string | null;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="lg-doms">
      {legend && (
        <legend>
          <span>{legend}</span>
          {action ? action : count && <span className="lg-count">{count}</span>}
        </legend>
      )}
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
  /** Слова поиска: совпадения подсвечены */
  q?: string;
  /** Ответ на проверку до входа; null — проверки нет */
  reach?: Reach | "checking" | null;
  /** Галочка строки; без неё строка только показывает ответ домена */
  check?: { on: boolean; disabled: boolean; onChange: (on: boolean) => void };
  onRemove?: () => void;
  /** Третья строка под адресом */
  sub?: string | undefined;
  /** Под именем: почему нет входа и что сделать */
  children?: ReactNode;
}
/** Строка домена: галочка, имя и адрес, ответ домена, «Убрать»; ниже — что сделать. */
export function DomainRow({ domain, outcome, q = "", reach = null, check, onRemove, sub, children }: RowProps) {
  const t = useT();
  const id = useId();
  const name = (
    <>
      <span className="lg-dname" title={domain.name}>
        <Marked text={domain.name} q={q} />
      </span>
      {/* Новый адрес: имя домена сервер скажет только после входа */}
      <span className="lg-da">
        {domain.name === domain.address ? t("login.nameLater") : <Marked text={domain.address} q={q} />}
      </span>
      {sub && <span className="lg-da lg-wrap">{sub}</span>}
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
      {outcome === "connecting" ? (
        <Connecting />
      ) : outcome ? (
        <Status outcome={outcome} />
      ) : reach ? (
        <Reached reach={reach} />
      ) : (
        <span />
      )}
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

/** Проверка до входа: сервер домена отвечает или нет. */
function Reached({ reach }: { reach: Reach | "checking" }) {
  const t = useT();
  if (reach === "checking") return <Connecting label={t("login.reach.checking")} />;
  if (reach === "down") return <Status outcome="noAnswer" />;
  return (
    <span className="lg-st lg-up">
      <span className="lg-dot" aria-hidden="true" />
      {t("login.reach.up")}
    </span>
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
