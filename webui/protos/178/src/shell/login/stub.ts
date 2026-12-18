// ЗАГЛУШКА до пути входа в контракте: в api/openapi.json нет входа и выхода (сессия — cookie session, есть только
// GET /me). Окно входа не обращается к серверу: домены, политика и ответы — постоянные значения, как их отдал бы сервер.

export const STATES = [
  "start",
  "first",
  "one",
  "many",
  "busy",
  "partial",
  "wrong",
  "twofa",
  "password",
  "supervisor",
  "expired",
] as const;
export type LoginState = (typeof STATES)[number];

export interface Domain {
  id: string;
  name: string;
  address: string;
}
/** Как домен ответил на вход; code, confirm, expired — домен ждёт второй шаг входа */
export type Outcome =
  "connecting" | "done" | "wrong" | "noAnswer" | "locked" | "schedule" | "code" | "confirm" | "expired";
export type Outcomes = Record<string, Outcome>;

/** Домены, которые браузер запомнил с прошлого входа. Имена доменов сервер до входа не раскрывает. */
export const DOMAINS: Domain[] = [
  { id: "hq", name: "Центральный офис", address: "10.0.11.30" },
  { id: "wh", name: "Склад Подольск", address: "10.0.11.34" },
  { id: "kzn", name: "Филиал Казань", address: "kzn.vms.local" },
];
export const MANY: Domain[] = [
  ...DOMAINS,
  { id: "spb", name: "Распределительный центр Санкт-Петербург — Шушары, корпус 2", address: "10.20.4.11:20109" },
  { id: "ekb", name: "Филиал Екатеринбург", address: "ekb-vms01.corp.local" },
  { id: "nsk", name: "Новосибирск — стоянка грузовиков", address: "10.40.0.7" },
  { id: "arch", name: "Архив видео (только чтение)", address: "archive.vms.local:20111" },
];

/** Какие домены в каком состоянии */
export function domainsOf(state: LoginState): Domain[] {
  if (state === "first") return [];
  if (state === "one") return DOMAINS.slice(0, 1);
  if (state === "many") return MANY;
  if (state === "partial") return MANY.slice(0, 6);
  return DOMAINS;
}
/** Ответы доменов в состоянии после попытки входа */
export function outcomesOf(state: LoginState, domains: Domain[]): Outcomes | null {
  if (state === "busy") return Object.fromEntries(domains.map((d) => [d.id, "connecting"]));
  if (state === "wrong") return Object.fromEntries(domains.map((d) => [d.id, "wrong"]));
  if (state === "partial")
    return { hq: "done", wh: "done", kzn: "wrong", spb: "noAnswer", ekb: "locked", nsk: "schedule" };
  return null;
}

export const STUB = {
  login: "admin",
  attemptsLeft: 2,
  lockMinutes: 15,
  idleMinutes: 30,
  lockedUntil: "14:35",
  fails: 5,
  schedule: "Рабочие часы",
  role: "Оператор смены",
  scheduleOpens: "сегодня в 08:00",
  /** Домены, которые требуют код 2FA */
  twoFactor: ["hq", "wh"],
  /** Домены, где роль требует подтверждения второго человека */
  supervisorIn: ["hq"],
  /** Домен, где кончился срок пароля */
  expiredIn: "wh",
  passwordPolicy: { minLength: 8, letter: true, digit: true, notLogin: true },
  /** Через столько заглушка «отвечает» */
  answerMs: 1200,
};

/** Состояние окна — из адреса: ?login=<состояние>. */
export function stateFromUrl(search = location.search): LoginState {
  const value = new URLSearchParams(search).get("login");
  return STATES.find((s) => s === value) ?? "start";
}
export const loginShown = (search = location.search) => new URLSearchParams(search).has("login");

function withState(state: LoginState | null): URL {
  const url = new URL(location.href);
  if (state) url.searchParams.set("login", state);
  else url.searchParams.delete("login");
  url.hash = "";
  return url;
}
/** Записать состояние в адрес без перехода: прямая ссылка на то, что видно. */
export function keepState(state: LoginState) {
  history.replaceState(null, "", withState(state));
}
/** Окно входа: сюда ведёт «Выйти» в меню пользователя. */
export const loginUrl = () => withState("start").href;
/** Вход удался: консоль на встроенном сервере. */
export function openConsole() {
  location.assign(withState(null));
}
