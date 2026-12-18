// Окно входа и его состояния для показа. Вход, шаги и выход идут путями контракта 0.100.0 (GET /signin, POST /signin,
// POST /signin/{attemptId}/steps, POST /signin/probe, DELETE /session). Ответы доменов на встроенном сервере задаёт его
// таблица доменов стенда (SIGNIN_STAND в api/server.js).
import { keyOf, type Known } from "./memory";
import stand from "./stand.json";

/**
 * Состояния для показа: прямая ссылка ?login=<состояние> кладёт домены в память браузера, заполняет поля и, где нужно,
 * сама нажимает «Войти». Ответ даёт сервер, а не страница.
 */
export const PRESETS = [
  "start",
  "first",
  "one",
  "many",
  "busy",
  "partial",
  "wrong",
  "wrong1",
  "twofa",
  "twofa1",
  "password",
  "supervisor",
  "expired",
] as const;
export type Preset = (typeof PRESETS)[number];

/** Сессия кончилась: сюда консоль ведёт после 401. Память браузера остаётся как есть. */
export const ENDED = "ended";

// Адреса стенда (api/server.js, SIGNIN_STAND). Имена, которые сервер назвал бы после входа, — в stand.json: браузер
// помнит их с прошлых входов
const NAMES: Record<string, string> = stand;
const HQ = "10.0.11.30";
const WH = "10.0.11.34";
const KZN = "kzn.vms.local";
const SPB = "10.20.4.11:20109";
const EKB = "ekb-vms01.corp.local";
const NSK = "10.40.0.7";
const MSK = "10.0.21.5";
const TULA = "tula-vms.corp.local";
const RND = "10.60.1.12";
const KLD = "10.70.3.2:20109";
// Логин стенда и пароли: пароль без «wrong» встроенный сервер принимает, с «wrong» — нет
const LOGIN = "root";
const GOOD = "Stand-2026";
const BAD = "wrong-password";
// Пока идёт вход, сервер отвечает через столько: ?latency встроенного сервера
const BUSY_MS = 120_000;

interface Seed {
  /** Домены в памяти браузера */
  addresses: string[];
  login?: string;
  password?: string;
  /** Сразу нажать «Войти» */
  submit?: boolean;
  /** Сессия кончилась: строка над полями */
  ended?: boolean;
}
const THREE = [HQ, WH, KZN];
const SEEDS: Record<Preset, Seed> = {
  start: { addresses: THREE },
  first: { addresses: [] },
  one: { addresses: [HQ] },
  many: { addresses: Object.keys(NAMES) },
  busy: { addresses: THREE, login: LOGIN, password: GOOD, submit: true },
  partial: { addresses: [HQ, WH, KZN, SPB, EKB, NSK], login: LOGIN, password: GOOD, submit: true },
  wrong: { addresses: THREE, login: LOGIN, password: BAD, submit: true },
  wrong1: { addresses: [HQ], login: LOGIN, password: BAD, submit: true },
  twofa: { addresses: [HQ, MSK, KLD], login: LOGIN, password: GOOD, submit: true },
  twofa1: { addresses: [MSK], login: LOGIN, password: GOOD, submit: true },
  password: { addresses: [HQ, WH, TULA], login: LOGIN, password: GOOD, submit: true },
  supervisor: { addresses: [HQ, WH, RND], login: LOGIN, password: GOOD, submit: true },
  expired: { addresses: THREE, login: LOGIN, ended: true },
};
// Последний вход в первые три домена: браузер помнит его сам
const LAST: Record<string, [days: number, time: string]> = {
  [keyOf(HQ)]: [1, "18:40"],
  [keyOf(WH)]: [3, "09:12"],
  [keyOf(KZN)]: [8, "14:05"],
};

/** Что открыть: состояние для показа, конец сессии или обычное окно входа. */
export interface Opening {
  preset: Preset | null;
  ended: boolean;
}
export function openingOf(search = location.search): Opening {
  const value = new URLSearchParams(search).get("login");
  return { preset: PRESETS.find((p) => p === value) ?? null, ended: value === ENDED };
}
export const loginShown = (search = location.search) => new URLSearchParams(search).has("login");

/** Состояние для показа: память браузера, поля и надо ли сразу войти. */
export function seedOf(preset: Preset, now = Date.now()) {
  const seed = SEEDS[preset];
  const known = seed.addresses.map((address): Known => {
    const name = NAMES[address];
    const last = LAST[keyOf(address)];
    return {
      address,
      ...(name && { name }),
      ...(last && { lastIn: { at: dayAt(now, last[0], last[1]), login: LOGIN } }),
    };
  });
  return {
    known,
    login: seed.login ?? "",
    password: seed.password ?? "",
    submit: !!seed.submit,
    ended: !!seed.ended,
  };
}
const dayAt = (now: number, daysAgo: number, hhmm: string) => {
  const at = new Date(now - daysAgo * 864e5);
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  at.setHours(h, m, 0, 0);
  return at.toISOString();
};

function urlOf(login: string | null): URL {
  const url = new URL(location.href);
  url.searchParams.delete("latency");
  if (login === null) url.searchParams.delete("login");
  else {
    url.searchParams.set("login", login);
    if (login === "busy") url.searchParams.set("latency", String(BUSY_MS));
  }
  url.hash = "";
  return url;
}
/** Окно входа: «Выйти» ведёт сюда, конец сессии — в ENDED, показ — в состояние. */
export const loginUrl = (state: Preset | typeof ENDED | "" = "") => urlOf(state).href;
/** Вход удался: консоль. */
export function openConsole() {
  location.assign(urlOf(null));
}
