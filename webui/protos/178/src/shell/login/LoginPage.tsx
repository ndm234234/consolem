import { useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { continueSignIn, getSignIn, signIn } from "../../core/api/gen/contract";
import type { SignInAttempt, SignInStep } from "../../core/api/gen/contract.schemas";
import { loginPage } from "../../core/api/loginPage";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import type { PlaceProblem } from "../../core/place/place";
import type { MessageKey } from "../../core/i18n/languages";
import { Icon } from "../../ui/Icon";
import { Tips } from "../../ui/Tips";
import { answersOf, nextStep, type Answers } from "./answer";
import "./login.css";
import { afterAnswer, keyOf, lastLogin, readKnown, writeKnown, type Domain, type Known } from "./memory";
import { SignIn, type Credentials, type Form } from "./SignIn";
import { NewPassword, Supervisor, TwoFactor } from "./Steps";
import { PRESETS, loginUrl, openConsole, openingOf, seedOf, type Preset } from "./state";

const PRESET_NAMES: Record<Preset, MessageKey> = {
  start: "login.state.start",
  first: "login.state.first",
  one: "login.state.one",
  many: "login.state.many",
  busy: "login.state.busy",
  partial: "login.state.partial",
  wrong: "login.state.wrong",
  wrong1: "login.state.wrong1",
  twofa: "login.state.twofa",
  twofa1: "login.state.twofa1",
  password: "login.state.password",
  supervisor: "login.state.supervisor",
  expired: "login.state.expired",
};
type Stage = "form" | "code" | "password" | "supervisor";

const domainOf = (k: Known): Domain => ({ ...k, id: keyOf(k.address) });
const knownOf = (d: Domain): Known => ({
  address: d.address,
  ...(d.name && { name: d.name }),
  ...(d.lastIn && { lastIn: d.lastIn }),
});

/**
 * Окно входа: один логин и пароль на все отмеченные домены, ответ каждого домена — в его строке; шаги, которых ждут
 * домены (код 2FA, новый пароль, второй человек), — по порядку. ?login=<состояние> открывает состояние для показа.
 * Окно на экране раньше сервера: запросы ждут started.
 */
export function LoginPage({ started }: { started: Promise<PlaceProblem | null> }) {
  const t = useT();
  const [opening] = useState(openingOf);
  // Состояние для показа кладёт домены в память браузера при открытии; обычное окно берёт память как есть
  const [start] = useState(() => {
    if (opening.preset) {
      const seed = seedOf(opening.preset);
      writeKnown(seed.known);
      return seed;
    }
    const known = readKnown();
    return { known, login: opening.ended ? lastLogin(known) : "", password: "", submit: false, ended: opening.ended };
  });
  // Места нет — запросов нет: окно сменит сообщение о месте (LoginApp)
  const ready = async () => {
    if (await started) throw new ApiError(0, null);
  };
  const info = useQuery({
    queryKey: ["signin"],
    queryFn: () => ready().then(() => getSignIn()),
    retry: false,
    staleTime: Infinity,
  });
  const [form, setForm] = useState<Form>(() => ({
    domains: start.known.map(domainOf),
    picked: new Set(start.known.map((d) => keyOf(d.address))),
    login: start.login,
    password: start.password,
    remember: false,
  }));
  const [attempt, setAttempt] = useState<SignInAttempt | null>(null);
  // Домены, чей ответ ждём; ключи адресов
  const [asking, setAsking] = useState<string[]>([]);
  const [stage, setStage] = useState<Stage>("form");
  const [error, setError] = useState<string | null>(null);
  // Новый круг — шаги и форма начинаются заново
  const [round, setRound] = useState(0);
  // Домены, вошедшие своим логином («Другой логин и пароль»): им не предлагаем новый пароль этого логина
  const [others, setOthers] = useState<ReadonlySet<string>>(() => new Set());
  // Запрос уже идёт: второй (Enter в пароле, пока идёт «Повторить») ждёт — ответы не перепишут друг друга
  const inFlight = useRef(false);
  const why = useProblemText();

  // Ответ сервера: имена и последний вход — в память браузера; затем шаг, которого ждут домены, или консоль
  const accept = (a: SignInAttempt, prev: SignInAttempt | null, list: Domain[], login: string) => {
    const known = afterAnswer(list.map(knownOf), a, prev, login, new Date().toISOString());
    writeKnown(known);
    setForm((f) => ({ ...f, domains: known.map(domainOf) }));
    setAttempt(a);
    const answers = answersOf(a);
    const step = nextStep(answers);
    setStage(step ?? "form");
    if (!step && Object.values(answers).every((x) => x.outcome === "done")) openConsole();
  };
  const ask = async (keys: string[], call: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setAsking(keys);
    setError(null);
    try {
      await ready();
      await call();
    } catch (e) {
      setError(why(e));
    } finally {
      inFlight.current = false;
      setAsking([]);
    }
  };
  const submit = (list: Domain[], on: Set<string>) => {
    if (inFlight.current) return;
    // Новый вход во все домены: прежние ответы не в счёт, поля и кнопка заняты, пока сервер не ответит
    setAttempt(null);
    const chosen = list.filter((d) => on.has(d.id));
    const { login, password, remember } = form;
    setForm((f) => ({ ...f, domains: list, picked: on }));
    void ask(
      chosen.map((d) => d.id),
      async () => {
        const a = await signIn({
          login,
          password,
          ...(remember && { remember: true }),
          domains: chosen.map((d) => ({ address: d.address.trim() })),
        });
        setOthers(new Set());
        accept(a, null, list, login);
      },
    );
  };
  // Шаги одной попытки — по очереди: код каждого домена — свой запрос
  const steps = (bodies: SignInStep[]) => {
    if (!attempt) return;
    const id = attempt.id;
    const list = form.domains;
    void ask(
      bodies.flatMap((b) => b.addresses.map(keyOf)),
      async () => {
        let prev: SignInAttempt | null = attempt;
        for (const body of bodies) {
          const a = await continueSignIn(id, body);
          const login = body.kind === "credentials" && body.login ? body.login : form.login;
          if (body.kind === "credentials") {
            const keys = body.addresses.map(keyOf);
            setOthers((o) => new Set([...o].filter((k) => !keys.includes(k)).concat(login === form.login ? [] : keys)));
          }
          accept(a, prev, list, login);
          prev = a;
        }
      },
    );
  };
  // Строка домена: «Повторить» — та же пара, «Другой логин и пароль» — своя
  const retry = (key: string, own?: Credentials) => {
    const d = attempt?.domains.find((x) => keyOf(x.address) === key);
    if (!d) return;
    steps([
      {
        kind: "credentials",
        addresses: [d.address],
        login: own?.login ?? form.login,
        password: own?.password ?? form.password,
      },
    ]);
  };
  // Адрес домена другой: прежние ответы — о прежнем списке. Попытка нового адреса не берёт, нужен новый вход
  const forget = () => {
    setAttempt(null);
    setError(null);
  };
  const restart = () => {
    setAttempt(null);
    setStage("form");
    setError(null);
    setRound((r) => r + 1);
  };

  // Состояние для показа само нажимает «Войти», один раз
  const fired = useRef(false);
  const autoSubmit = useEffectEvent(() => submit(form.domains, form.picked));
  useEffect(() => {
    if (!start.submit || fired.current) return;
    fired.current = true;
    autoSubmit();
  }, [start.submit]);

  // Система не знает входа из консоли: её страница входа из config.json
  const noSignIn = info.error instanceof ApiError && info.error.status === 404;
  useEffect(() => {
    const page = loginPage();
    if (noSignIn && page) location.assign(page);
  }, [noSignIn]);

  const answers = attempt ? answersOf(attempt) : null;
  const shown: Answers | null = asking.length
    ? { ...answers, ...Object.fromEntries(asking.map((k) => [k, { outcome: "connecting" as const }])) }
    : answers;
  // Строки шагов: домены попытки, имя — какое сервер назвал
  const rows: Domain[] = (attempt?.domains ?? []).map((d) => {
    const id = keyOf(d.address);
    const mine = form.domains.find((x) => x.id === id);
    return { ...(mine ?? { address: d.address }), id, ...(d.name && { name: d.name }) };
  });
  const busy = asking.length > 0;
  const stepProps = { rows, answers: answers ?? {}, busy, error, onSteps: steps, onBack: restart };
  const view =
    attempt && stage === "code" ? (
      <TwoFactor key={round} {...stepProps} />
    ) : attempt && stage === "password" ? (
      <NewPassword key={round} {...stepProps} login={form.login} others={others} />
    ) : attempt && stage === "supervisor" ? (
      <Supervisor key={round} {...stepProps} />
    ) : (
      <SignIn
        key={round}
        form={form}
        onForm={setForm}
        answers={shown}
        going={busy && !attempt}
        info={info.data ?? null}
        ended={start.ended}
        error={noSignIn ? t("login.noSignIn") : error}
        onSubmit={submit}
        onRetry={retry}
        onForget={forget}
        onRestart={restart}
      />
    );
  return (
    <div className="lg-page">
      <main className="lg-main">{view}</main>
      <ReviewBar preset={opening.preset} />
      <Tips />
    </div>
  );
}

/** Текст отказа сервера для человека. */
function useProblemText() {
  const t = useT();
  return (e: unknown): string => {
    if (!(e instanceof ApiError)) return t("login.err.other");
    const p = e.problem;
    const reason = p?.params?.["reason"];
    if (e.status === 0) return t("login.err.network");
    if (e.status === 429) return t("login.err.rate", { sec: Number(p?.params?.["retryAfter"]) || 30 });
    if (e.status === 404) return t("login.err.gone");
    if (p?.code === "PASSWORD_POLICY") return t(reason === "history" ? "login.pwdHistory" : "access.password.bad");
    if (p?.code === "VALIDATION_FAILED" && reason === "limit")
      return t("login.err.limit", { max: Number(p.params?.["max"]) || 1 });
    return t("login.err.other");
  };
}

/** Только в прототипе: состояния окна для показа. Ссылка открывает окно заново. */
function ReviewBar({ preset }: { preset: Preset | null }) {
  const t = useT();
  return (
    <div className="lg-stub" role="note">
      <Icon name="eye" size={14} />
      <span>{t("login.review")}</span>
      <label>
        {t("login.stubState")}{" "}
        <select
          value={preset ?? ""}
          onChange={(e) => {
            const next = PRESETS.find((s) => s === e.target.value);
            if (next) location.assign(loginUrl(next));
          }}
        >
          {!preset && <option value="">{t("login.state.live")}</option>}
          {PRESETS.map((s) => (
            <option key={s} value={s}>
              {t(PRESET_NAMES[s])}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
