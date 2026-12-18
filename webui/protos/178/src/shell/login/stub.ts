// ЗАГЛУШКА до пути входа в контракте: в api/openapi.json нет входа (сессия — cookie session, есть только GET /me).
// Окно входа не обращается к серверу: домены, политика и ответы — постоянные значения, как их отдал бы сервер.

export const STATES = [
  "start",
  "one",
  "many",
  "busy",
  "wrong",
  "noanswer",
  "partial",
  "twofa",
  "password",
  "supervisor",
  "locked",
  "schedule",
  "expired",
] as const;
export type LoginState = (typeof STATES)[number];

export interface Domain {
  id: string;
  name: string;
  address: string;
  /** Домен сервера, который отдал страницу: через него идёт вход */
  main?: boolean;
}
/** Как домен ответил на вход */
export type Outcome = "done" | "refused" | "noAnswer" | "connecting";

/** Домены, которые браузер запомнил с прошлого входа. Имена доменов сервер до входа не раскрывает. */
export const DOMAINS: Domain[] = [
  { id: "hq", name: "Центральный офис", address: "10.0.11.30", main: true },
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
export const PARTIAL: Record<string, Outcome> = { hq: "done", wh: "done", kzn: "refused", spb: "noAnswer" };
export const PARTIAL_DOMAINS: Domain[] = [...DOMAINS, MANY[3] as Domain];

export const STUB = {
  server: "10.0.11.30",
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

/** Записать состояние в адрес без перехода: прямая ссылка на то, что видно. */
export function keepState(state: LoginState) {
  const url = new URL(location.href);
  url.searchParams.set("login", state);
  history.replaceState(null, "", url);
}
/** Вход удался: консоль на встроенном сервере. */
export function openConsole() {
  const url = new URL(location.href);
  url.searchParams.delete("login");
  location.assign(url);
}
