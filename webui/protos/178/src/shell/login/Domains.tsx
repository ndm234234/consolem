import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { probeSignIn } from "../../core/api/gen/contract";
import type { SignInProbeItemState } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Icon, type IconName } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { chunks, type Answer, type Answers, type Outcome } from "./answer";
import { Connecting, Field, PasswordInput } from "./fields";
import { keyOf, type Domain } from "./memory";
import type { Credentials } from "./SignIn";

/** Список доменов от стольких пунктов — с поиском (docs/design-rules.md, «Длинный список — с поиском») */
const SEARCH_MIN = 8;
// Ответ на проверку до входа держится столько: потом её можно спросить снова
const PROBE_MS = 30_000;

/** Новый адрес домена id, пока его не сохранили */
export interface Edit {
  id: string;
  address: string;
}
interface Props {
  domains: Domain[];
  picked: Set<string>;
  /** Ответы доменов после попытки входа; null — попытки ещё не было */
  answers: Answers | null;
  /** Идёт вход во все домены: список не меняется */
  going: boolean;
  /** Одна причина отказа на все домены: её показывает само окно, в строках — только ответ */
  common: Answer | null;
  /** Сколько доменов сервер проверяет до входа одним запросом (SignInInfo.domainsMax); null — проверки нет */
  probeMax: number | null;
  /** Адрес в поле адреса: его берёт и «Войти» */
  address: string;
  error: string | null;
  onAddress: (a: string) => void;
  onPick: (picked: Set<string>) => void;
  onAdd: (d: Domain) => void;
  onRemove: (id: string) => void;
  /** Адрес, который сейчас меняют; null — никакой */
  edit: Edit | null;
  editError: string | null;
  onEdit: (e: Edit | null) => void;
  onSaveEdit: () => void;
  /** Войти в один домен ещё раз: повтор или свой логин и пароль */
  onRetry: (id: string, own?: Credentials) => void;
}
/** Домены, в которые консоль войдёт с этим логином и паролем, и как ответил каждый. */
export function Domains(p: Props) {
  const t = useT();
  const when = useWhen();
  const { domains, picked, answers, going, probeMax } = p;
  const empty = domains.length === 0;
  const solo = domains.length === 1;
  const [adding, setAdding] = useState(false);
  const { edit } = p;
  // «Отмена» правки адреса возвращает фокус туда, откуда её открыли: карандаш строки или ссылка у заголовка
  const opener = useRef<HTMLButtonElement>(null);
  const [cancelled, setCancelled] = useState(false);
  const [dup, setDup] = useState(false);
  const outcomeOf = (d: Domain) => answers?.[d.id]?.outcome ?? null;
  const anyDone = domains.some((d) => outcomeOf(d) === "done");
  const connecting = domains.some((d) => outcomeOf(d) === "connecting");
  const add = (keepOpen: boolean) => {
    const a = p.address.trim();
    if (!a) return;
    if (domains.some((d) => d.id === keyOf(a))) {
      setDup(true);
      return;
    }
    p.onAdd({ id: keyOf(a), address: a });
    p.onAddress("");
    setAdding(keepOpen);
  };
  const [q, setQ] = useState("");
  // Строка с открытым полем адреса видна и вне поиска: её поле берёт «Войти»
  const shown = domains.filter((d) => d.id === edit?.id || matches(q, d.name ?? "", d.address));
  // Проверка до входа: отвечает ли сервер каждого домена. Новый адрес — новая проверка, прежние ответы видны до неё.
  // Один запрос несёт не больше domainsMax адресов; отказ одного запроса (429) не отнимает ответы других
  const addresses = domains.map((d) => d.address.trim());
  const probing = useQuery({
    queryKey: ["signin", "probe", addresses],
    queryFn: async () => {
      const asked = chunks(addresses, probeMax ?? 1).map((part) => probeSignIn({ addresses: part }));
      return (await Promise.allSettled(asked)).flatMap((x) => (x.status === "fulfilled" ? x.value.items : []));
    },
    enabled: probeMax !== null && addresses.length > 0,
    placeholderData: keepPreviousData,
    staleTime: PROBE_MS,
    retry: false,
  });
  const reachOf = (d: Domain): Reach | null => {
    if (answers || probeMax === null) return null;
    const item = probing.data?.find((x) => keyOf(x.address) === d.id);
    if (item) return item.state;
    return probing.isFetching ? "checking" : null;
  };
  const count = answers
    ? t("login.inCount", { n: domains.filter((d) => outcomeOf(d) === "done").length, m: domains.length })
    : t("login.picked", { n: domains.filter((d) => picked.has(d.id)).length, m: domains.length });
  const lastIn = (d: Domain) => d.lastIn && t("login.lastIn", { when: when(d.lastIn.at), login: d.lastIn.login });
  const one = domains[0];
  // Итог входа для читалки: пока домены отвечают — пусто, поэтому тот же итог она скажет снова. Неверную пару единственного
  // домена говорит ошибка под паролем
  const whyText = useWhyText();
  const oneAnswer = solo && one ? answers?.[one.id] : undefined;
  const said =
    !answers || domains.some((d) => outcomeOf(d) === "connecting")
      ? ""
      : oneAnswer
        ? oneAnswer.outcome === "wrong"
          ? ""
          : whyText(oneAnswer)
        : t("login.said", { n: domains.filter((d) => outcomeOf(d) === "done").length, m: domains.length });
  // Адрес меняют в любой момент, пока домен не вошёл: и до входа, и после отказа
  const openEdit = (d: Domain, from: HTMLButtonElement) => {
    opener.current = from;
    setCancelled(false);
    p.onEdit({ id: d.id, address: d.address });
  };
  const editor = edit && (
    <AddressRow
      label={solo ? t("login.address") : t("login.newAddress")}
      value={edit.address}
      action={t("login.save")}
      busy={connecting}
      error={p.editError}
      onChange={(address) => p.onEdit({ ...edit, address })}
      onDo={p.onSaveEdit}
      onCancel={() => {
        p.onEdit(null);
        setCancelled(true);
        opener.current?.focus();
      }}
    />
  );
  const why = (d: Domain) => {
    const answer = answers?.[d.id];
    return (
      answer && (
        <Why
          answer={answer}
          common={p.common}
          other={anyDone}
          onRetry={() => p.onRetry(d.id)}
          onOther={(own) => p.onRetry(d.id, own)}
        />
      )
    );
  };
  return (
    <DomainList
      legend={domains.length > 1 ? t("login.domains") : t("login.domain")}
      count={domains.length > 1 ? count : null}
      said={said}
      action={
        one &&
        solo &&
        !going &&
        !edit &&
        !adding && (
          <button
            type="button"
            className="lk lg-chg"
            disabled={connecting}
            autoFocus={cancelled}
            onClick={(e) => openEdit(one, e.currentTarget)}
          >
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
            {(id, about) => (
              <input
                id={id}
                aria-describedby={about}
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
      {solo && one && !edit && (
        <ul className="lg-dlist lg-solo">
          <DomainRow domain={one} outcome={outcomeOf(one)} reach={reachOf(one)} sub={lastIn(one)}>
            {why(one)}
          </DomainRow>
        </ul>
      )}
      {solo && editor}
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
                {...(!going &&
                  outcome !== "done" && {
                    edit: { open: edit?.id === d.id, disabled: connecting, onOpen: (from) => openEdit(d, from) },
                  })}
                {...(!answers && !going && { onRemove: () => p.onRemove(d.id) })}
              >
                {edit?.id === d.id ? editor : why(d)}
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
        !(solo && edit) &&
        (adding ? (
          <AddressRow
            label={t("login.address")}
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
  label,
  value,
  action,
  busy = false,
  error,
  onChange,
  onDo,
  onCancel,
}: {
  label: string;
  value: string;
  action: string;
  /** Домен отвечает: сохранить пока нельзя */
  busy?: boolean;
  error: string | null;
  onChange: (v: string) => void;
  onDo: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <div className="lg-add">
      <Field label={label} hint={t("login.addressHint")} error={error}>
        {(id, about) => (
          <input
            id={id}
            aria-describedby={about}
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
                if (value.trim() && !busy) onDo();
              }
              if (e.key === "Escape") onCancel();
            }}
          />
        )}
      </Field>
      <div className="lg-addact">
        <button type="button" className="btn s" disabled={!value.trim() || busy} onClick={onDo}>
          {action}
        </button>
        <button type="button" className="lk" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}

/** Колонка доменов: заголовок со счётчиком или действием и содержимое. Прокручивается только список. */
export function DomainList({
  legend,
  count,
  said,
  action,
  children,
}: {
  legend: string;
  count: string | null;
  /** Что сказать читалке вместо счётчика; не задано — сам счётчик */
  said?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="lg-doms" role="group" aria-labelledby={id}>
      <div className="lg-legend">
        <span id={id}>{legend}</span>
        {/* Итог входа читалка называет один раз, а не каждую строку */}
        {said !== undefined && (
          <span className="lg-said" role="status">
            {said}
          </span>
        )}
        {action
          ? action
          : count && (
              <span className="lg-count" {...(said === undefined && { role: "status" })}>
                {count}
              </span>
            )}
      </div>
      {children}
    </div>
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
  /** Изменить адрес домена: поле открывается под строкой */
  edit?: { open: boolean; disabled: boolean; onOpen: (from: HTMLButtonElement) => void };
  /** Третья строка под адресом */
  sub?: string | undefined;
  /** Под именем: почему нет входа и что сделать */
  children?: ReactNode;
}
/** Строка домена: галочка, имя и адрес, ответ домена, «Изменить адрес» и «Убрать»; ниже — что сделать. */
export function DomainRow(p: RowProps) {
  const { domain, outcome, q = "", reach = null, check, onRemove, edit, sub, children } = p;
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
      <span className="lg-acts">
        {edit && (
          <button
            type="button"
            className="lg-x"
            aria-label={t("login.change")}
            title={t("login.change")}
            aria-expanded={edit.open}
            disabled={edit.disabled}
            onClick={(e) => edit.onOpen(e.currentTarget)}
          >
            <Icon name="pencil" size={14} />
          </button>
        )}
        {onRemove && (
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
      </span>
      {children}
    </li>
  );
}

/** Проверка до входа: сервер домена отвечает, нет или консоль туда не ходит. */
function Reached({ reach }: { reach: Reach }) {
  const t = useT();
  if (reach === "checking") return <Connecting label={t("login.reach.checking")} />;
  if (reach === "refused") return <Status outcome="refused" />;
  // down; незнакомое состояние — тоже down: так велит контракт
  if (reach !== "up") return <Status outcome="noAnswer" />;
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
  const { formatDate, formatTime } = useIntl();
  return (at: string) => {
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const shift = Math.round((day(new Date(at)) - day(new Date())) / 864e5);
    const time = formatTime(at, { hour: "2-digit", minute: "2-digit" });
    if (shift === 0) return t("login.todayAt", { time });
    if (shift === 1) return t("login.tomorrowAt", { time });
    if (shift === -1) return t("login.yesterdayAt", { time });
    return `${formatDate(at, { day: "2-digit", month: "2-digit", year: "numeric" })} ${time}`;
  };
}

/** Почему домен не принял вход. Нет времени в ответе — не обещаем его: домен мог его не сообщить. */
export function useWhyText() {
  const t = useT();
  const when = useWhen();
  return (answer: Answer): string => {
    const { attemptsLeft: n, lockMinutes: min } = answer;
    switch (answer.outcome) {
      case "wrong":
        if (n === undefined) return t("login.why.wrong");
        return min ? t("login.why.left", { n, min }) : t("login.why.leftAdmin", { n });
      case "noAnswer":
        return t("login.why.noAnswer");
      case "locked":
        return answer.lockedUntil
          ? t("login.why.locked", { when: when(answer.lockedUntil) })
          : t("login.why.lockedNoTime");
      case "schedule":
        return answer.opensAt ? t("login.why.schedule", { when: when(answer.opensAt) }) : t("login.why.scheduleNoTime");
      case "refused":
        return t(REFUSED[answer.reason ?? ""] ?? "login.why.refused.other");
      default:
        return "";
    }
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
  common,
  other,
  onRetry,
  onOther,
}: {
  answer: Answer;
  common: Answer | null;
  /** Другие домены вход приняли: этому можно дать свой логин и пароль */
  other: boolean;
  onRetry: () => void;
  onOther: (own: Credentials) => void;
}) {
  const t = useT();
  const whyText = useWhyText();
  const [open, setOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const send = () => {
    if (login.trim() && password) onOther({ login: login.trim(), password });
  };
  if (common) {
    // Причина уже сказана у полей; своё у домена — только число попыток, если оно у доменов разное
    const { attemptsLeft: n, lockMinutes: min } = answer;
    if (answer.outcome !== "wrong" || n === undefined || common.attemptsLeft !== undefined) return null;
    return <div className="lg-why">{min ? t("login.left", { n, min }) : t("login.leftAdmin", { n })}</div>;
  }
  switch (answer.outcome) {
    case "noAnswer":
      return (
        <div className="lg-why lg-why-line">
          <span>{whyText(answer)}</span>
          <button type="button" className="btn s" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      );
    case "locked":
    case "schedule":
    case "refused":
      return <div className="lg-why">{whyText(answer)}</div>;
    case "wrong":
      return (
        <div className="lg-why">
          <span>{whyText(answer)}</span>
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
