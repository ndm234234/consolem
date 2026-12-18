import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { probeSignIn } from "../../core/api/gen/contract";
import type { SignInProbeItemState } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useMoment } from "../../sections/access/useWords";
import { Icon, type IconName } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import type { Answer, Answers, Outcome } from "./answer";
import { Connecting, Field, PasswordInput } from "./fields";
import { keyOf, type Domain } from "./memory";
import type { Credentials } from "./SignIn";

/** Список доменов от стольких пунктов — с поиском (docs/design-rules.md, «Длинный список — с поиском») */
const SEARCH_MIN = 8;
// Ответ на проверку до входа держится столько: потом её можно спросить снова
const PROBE_MS = 30_000;

interface Props {
  domains: Domain[];
  picked: Set<string>;
  /** Ответы доменов после попытки входа; null — попытки ещё не было */
  answers: Answers | null;
  /** Идёт вход во все домены: список не меняется */
  going: boolean;
  /** Одна колонка: один домен — карточка без галочки, доменов нет — поле адреса */
  cols: 1 | 2;
  /** Сервер проверяет домены до входа (SignInInfo.probe) */
  probe: boolean;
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
  onRetry: (id: string, own?: Credentials) => void;
}
/** Домены, в которые консоль войдёт с этим логином и паролем, и как ответил каждый. */
export function Domains(p: Props) {
  const t = useT();
  const when = useWhen();
  const { domains, picked, answers, going, cols } = p;
  const empty = domains.length === 0;
  const solo = cols === 1 && domains.length === 1;
  const few = cols === 1 && domains.length <= 1;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dup, setDup] = useState(false);
  const outcomeOf = (d: Domain) => answers?.[d.id]?.outcome ?? null;
  const anyDone = domains.some((d) => outcomeOf(d) === "done");
  const taken = (a: string, except?: string) => domains.some((d) => d.id === keyOf(a) && d.id !== except);
  const add = (keepOpen: boolean) => {
    const a = p.address.trim();
    if (!a) return;
    if (taken(a)) {
      setDup(true);
      return;
    }
    p.onAdd({ id: keyOf(a), address: a });
    p.onAddress("");
    setAdding(keepOpen);
  };
  const [q, setQ] = useState("");
  const shown = domains.filter((d) => matches(q, d.name ?? "", d.address));
  // Проверка до входа: отвечает ли сервер каждого домена. Новый адрес — новый запрос, прежние ответы видны до него
  const addresses = domains.map((d) => d.address.trim());
  const probing = useQuery({
    queryKey: ["signin", "probe", addresses],
    queryFn: () => probeSignIn({ addresses }),
    enabled: p.probe && addresses.length > 0,
    placeholderData: keepPreviousData,
    staleTime: PROBE_MS,
    retry: false,
  });
  const reachOf = (d: Domain): Reach | null => {
    if (answers || !p.probe) return null;
    const item = probing.data?.items.find((x) => keyOf(x.address) === d.id);
    if (item) return item.state;
    return probing.isFetching ? "checking" : null;
  };
  const count = answers
    ? t("login.inCount", { n: domains.filter((d) => outcomeOf(d) === "done").length, m: domains.length })
    : t("login.picked", { n: domains.filter((d) => picked.has(d.id)).length, m: domains.length });
  const lastIn = (d: Domain) => d.lastIn && t("login.lastIn", { when: when(d.lastIn.at), login: d.lastIn.login });
  const one = domains[0];
  const why = (d: Domain) => {
    const answer = answers?.[d.id];
    return (
      answer && (
        <Why answer={answer} other={anyDone} onRetry={() => p.onRetry(d.id)} onOther={(own) => p.onRetry(d.id, own)} />
      )
    );
  };
  return (
    <DomainList
      legend={empty ? null : few ? t("login.domain") : t("login.domains")}
      count={few ? null : count}
      action={
        solo &&
        !answers &&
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
          <DomainRow domain={one} outcome={outcomeOf(one)} reach={reachOf(one)} sub={lastIn(one)}>
            {/* Отказ одного домена — под паролем: там его исправляют */}
            {outcomeOf(one) !== "wrong" && why(one)}
          </DomainRow>
        </ul>
      )}
      {solo && one && editing && (
        <EditAddress
          initial={one.address}
          taken={(a) => taken(a, one.id)}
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
            const outcome = outcomeOf(d);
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
                {...(!answers && !going && { onRemove: () => p.onRemove(d.id) })}
              >
                {why(d)}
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
        !answers &&
        !going &&
        !editing &&
        (adding ? (
          <AddressRow
            value={p.address}
            action={t("login.addDo")}
            error={dup ? t("login.dup") : null}
            onChange={(a) => {
              setDup(false);
              p.onAddress(a);
            }}
            onDo={() => add(false)}
            onCancel={() => {
              setDup(false);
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
            {anyDone && domains.some((d) => outcomeOf(d) !== "done") ? t("login.partialNote") : t("login.domainsNote")}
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
  error,
  onChange,
  onDo,
  onCancel,
}: {
  value: string;
  action: string;
  error: string | null;
  onChange: (v: string) => void;
  onDo: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <div className="lg-add">
      <Field label={t("login.address")} hint={t("login.addressHint")} error={error}>
        {(id) => (
          <input
            id={id}
            type="text"
            autoFocus
            spellCheck={false}
            autoCapitalize="none"
            aria-invalid={!!error}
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
  taken,
  onSave,
  onCancel,
}: {
  initial: string;
  /** Адрес уже есть в списке */
  taken: (a: string) => boolean;
  onSave: (a: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const [dup, setDup] = useState(false);
  return (
    <AddressRow
      value={value}
      action={t("login.save")}
      error={dup ? t("login.dup") : null}
      onChange={(v) => {
        setDup(false);
        setValue(v);
      }}
      onDo={() => {
        if (taken(value)) setDup(true);
        else onSave(value.trim());
      }}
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

/** Ответ домена на проверку до входа */
type Reach = SignInProbeItemState | "checking";

const ICONS: Record<Exclude<Outcome, "connecting">, IconName> = {
  done: "circle-check",
  wrong: "circle-x",
  noAnswer: "unplug",
  locked: "lock",
  schedule: "calendar-days",
  code: "shield-check",
  confirm: "users",
  expired: "key-round",
  refused: "shield",
};
interface RowProps {
  domain: Domain;
  outcome: Outcome | null;
  /** Слова поиска: совпадения подсвечены */
  q?: string;
  /** Ответ на проверку до входа; null — проверки нет */
  reach?: Reach | null;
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
  const title = domain.name ?? domain.address;
  const name = (
    <>
      <span className="lg-dname" title={title}>
        <Marked text={title} q={q} />
      </span>
      {/* Новый адрес: имя домена сервер скажет только после входа */}
      <span className="lg-da">{domain.name ? <Marked text={domain.address} q={q} /> : t("login.nameLater")}</span>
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

/** Проверка до входа: сервер домена отвечает, нет или консоль туда не ходит. */
function Reached({ reach }: { reach: Reach }) {
  const t = useT();
  if (reach === "checking") return <Connecting label={t("login.reach.checking")} />;
  if (reach === "down") return <Status outcome="noAnswer" />;
  if (reach === "refused") return <Status outcome="refused" />;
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
    refused: t("login.st.refused"),
  }[outcome];
  return (
    <span className="lg-st">
      <Icon name={ICONS[outcome]} size={14} />
      {text}
    </span>
  );
}

/** Когда: «сегодня в 14:35», «завтра в 08:00», «вчера в 18:40», иначе день и время. */
export function useWhen() {
  const t = useT();
  const { formatTime } = useIntl();
  const moment = useMoment();
  return (at: string) => {
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const shift = Math.round((day(new Date(at)) - day(new Date())) / 864e5);
    const time = formatTime(at, { hour: "2-digit", minute: "2-digit" });
    if (shift === 0) return t("login.todayAt", { time });
    if (shift === 1) return t("login.tomorrowAt", { time });
    if (shift === -1) return t("login.yesterdayAt", { time });
    return moment(at);
  };
}

/** Неверный пароль: сколько попыток осталось и что будет потом. */
export function useWrongText() {
  const t = useT();
  return (answer: Answer) => {
    const { attemptsLeft: n, lockMinutes: min } = answer;
    if (n === undefined) return t("login.why.wrong");
    return min ? t("login.why.left", { n, min }) : t("login.why.leftAdmin", { n });
  };
}

const REFUSED: Record<string, MessageKey> = {
  address: "login.why.refused.address",
  twoFactorSetup: "login.why.refused.twoFactorSetup",
  ipNotAllowed: "login.why.refused.ipNotAllowed",
  disabled: "login.why.refused.disabled",
  sessions: "login.why.refused.sessions",
};

/** Почему домен не принял вход и что сделать. */
function Why({
  answer,
  other,
  onRetry,
  onOther,
}: {
  answer: Answer;
  /** Другие домены вход приняли: этому можно дать свой логин и пароль */
  other: boolean;
  onRetry: () => void;
  onOther: (own: Credentials) => void;
}) {
  const t = useT();
  const when = useWhen();
  const wrongText = useWrongText();
  const [open, setOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const send = () => {
    if (login.trim() && password) onOther({ login: login.trim(), password });
  };
  switch (answer.outcome) {
    case "noAnswer":
      return (
        <div className="lg-why lg-why-line">
          <span>{t("login.why.noAnswer")}</span>
          <button type="button" className="btn s" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      );
    case "locked":
      return (
        <div className="lg-why">
          {answer.lockedUntil ? t("login.why.locked", { when: when(answer.lockedUntil) }) : t("login.why.lockedAdmin")}
        </div>
      );
    case "schedule":
      return (
        <div className="lg-why">
          {answer.opensAt ? t("login.why.schedule", { when: when(answer.opensAt) }) : t("login.why.scheduleToday")}
        </div>
      );
    case "refused":
      return <div className="lg-why">{t(REFUSED[answer.reason ?? ""] ?? "login.why.refused.other")}</div>;
    case "wrong":
      return (
        <div className="lg-why">
          <span>{wrongText(answer)}</span>
          {other && !open && (
            <button type="button" className="lk lg-other" onClick={() => setOpen(true)}>
              {t("login.other")}
            </button>
          )}
          {open && (
            // Enter в этих полях входит в этот домен, а не отправляет всё окно
            <div className="lg-own">
              <div className="lg-two">
                <Field label={t("login.login")}>
                  {(id) => (
                    <input
                      id={id}
                      type="text"
                      autoComplete="off"
                      autoFocus
                      spellCheck={false}
                      value={login}
                      onChange={(e) => setLogin(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        send();
                      }}
                    />
                  )}
                </Field>
                <Field label={t("login.password")}>
                  {(id) => (
                    <PasswordInput id={id} autoComplete="off" value={password} onChange={setPassword} onEnter={send} />
                  )}
                </Field>
              </div>
              <button type="button" className="btn s" disabled={!login.trim() || !password} onClick={send}>
                {t("login.enter")}
              </button>
            </div>
          )}
        </div>
      );
    default:
      return null;
  }
}
