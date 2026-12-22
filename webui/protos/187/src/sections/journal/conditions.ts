import type { ListJournalParams } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";

export const LEVELS = ["alarm", "error", "audit", "info", "service"] as const;
export type Level = (typeof LEVELS)[number];
/** Поля, у которых есть «только такие» и «скрыть такие». Имена — параметров GET /journal. */
export const FIELDS = ["deviceId", "actor", "kind"] as const;
export type Field = (typeof FIELDS)[number];
const HOUR = 3_600_000;
export const RANGES = { "1h": HOUR, "24h": 24 * HOUR, "7d": 168 * HOUR, "30d": 720 * HOUR } as const;
export type Range = keyof typeof RANGES;

/** Где случилось: один сервер или один домен. by — имя параметра GET /journal. */
export interface Place {
  by: "serverId" | "domainId";
  id: string;
}

export interface Conditions {
  range: Range;
  /** Свой период вместо range: вокруг события из ссылки */
  span: { from: number; to: number } | null;
  /** Пусто — все группы, кроме служебных */
  levels: readonly Level[];
  service: boolean;
  only: Readonly<Record<Field, readonly string[]>>;
  not: Readonly<Record<Field, readonly string[]>>;
  texts: readonly string[];
  /** Нет — все домены и серверы */
  place?: Place | null;
}
const none = { deviceId: [], actor: [], kind: [] };
export const START: Conditions = {
  range: "24h",
  span: null,
  levels: [],
  service: false,
  only: none,
  not: none,
  texts: [],
};

export const toggled = <T>(list: readonly T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

/** Показать только такие или скрыть такие: одно значение не бывает в обоих списках. */
export function withValue(c: Conditions, field: Field, value: string, how: "only" | "not"): Conditions {
  const other = how === "only" ? "not" : "only";
  return {
    ...c,
    [how]: { ...c[how], [field]: [...new Set([...c[how][field], value])] },
    [other]: { ...c[other], [field]: c[other][field].filter((v) => v !== value) },
  };
}
export function withoutValue(c: Conditions, field: Field, value: string): Conditions {
  const drop = (list: readonly string[]) => list.filter((v) => v !== value);
  return {
    ...c,
    only: { ...c.only, [field]: drop(c.only[field]) },
    not: { ...c.not, [field]: drop(c.not[field]) },
  };
}
/** Значение поля — единственное. */
export function withOnly(c: Conditions, field: Field, value: string): Conditions {
  return withValue({ ...c, only: { ...c.only, [field]: [] } }, field, value, "only");
}
export function withoutField(c: Conditions, field: Field): Conditions {
  return { ...c, only: { ...c.only, [field]: [] }, not: { ...c.not, [field]: [] } };
}

export const levelShown = (c: Conditions, level: Level) =>
  c.levels.length ? c.levels.includes(level) : level !== "service" || c.service;
/** Флажок группы. Отмечены ровно все, кроме служебных, — условия нет. */
export function withLevel(c: Conditions, level: Level): Conditions {
  const shown = LEVELS.filter((l) => (l === level) !== levelShown(c, l));
  const usual = !shown.length || LEVELS.every((l) => shown.includes(l) === (l !== "service"));
  return { ...c, service: false, levels: usual ? [] : shown };
}

/** Убрать последнее условие: Backspace в пустом поле. */
export function withoutLast(c: Conditions): Conditions {
  if (c.span) return { ...c, span: null };
  if (c.texts.length) return { ...c, texts: c.texts.slice(0, -1) };
  if (c.place) return { ...c, place: null };
  if (c.levels.length) return { ...c, levels: c.levels.slice(0, -1) };
  for (const field of FIELDS.toReversed()) {
    const last = c.not[field].at(-1) ?? c.only[field].at(-1);
    if (last !== undefined) return withoutValue(c, field, last);
  }
  return c;
}

/** Период — параметрами GET /journal. now — момент, от которого считают «за 24 часа». */
export function period(c: Conditions, now: number): ListJournalParams {
  const iso = (ms: number) => new Date(ms).toISOString();
  return c.span ? { from: iso(c.span.from), to: iso(c.span.to) } : { from: iso(now - RANGES[c.range]) };
}
/** Параметры GET /journal у системы с поиском по журналу. */
export function params(c: Conditions, typed: string, now: number): ListJournalParams {
  const p = period(c, now);
  const q = joinTexts([...c.texts, typed.trim()]);
  if (q) p.q = q;
  if (c.levels.length) p.level = c.levels.join(",");
  else if (!c.service) p.levelNot = "service";
  for (const field of FIELDS) {
    if (c.only[field].length) p[field] = c.only[field].join(",");
    if (c.not[field].length) p[`${field}Not`] = c.not[field].join(",");
  }
  if (c.only.deviceId.length) p.deviceMatch = "exact";
  if (c.place) p[c.place.by] = c.place.id;
  return p;
}

/**
 * Условия-тексты — «и» между собой, «|» — «или» внутри своего условия. У сервера «|» делит весь запрос, поэтому
 * «камера|сервер» и «вход» уходят как «камера вход|сервер вход».
 */
export function joinTexts(texts: readonly string[]): string {
  let groups = [""];
  for (const text of texts) {
    const options = splitOr(text);
    if (!options.length) continue;
    if (groups.length * options.length > 64) return texts.join(" ");
    groups = groups.flatMap((g) => options.map((o) => `${g} ${o}`.trim()));
  }
  return groups.filter(Boolean).join("|");
}
// «|» внутри кавычек — обычный знак
const splitOr = (text: string) => (text.match(/(?:"[^"]*"?|[^|"])+/g) ?? []).map((part) => part.trim()).filter(Boolean);

/** Слова запроса для подсветки. */
export const terms = (texts: readonly string[]) =>
  texts
    .join(" ")
    .split(/[\s|"]+/)
    .filter((w) => w && !w.startsWith("-"))
    .join(" ");

/** Слова поиска на языке интерфейса: «камера:», «не». */
export type Scope = "camera" | "server" | "object" | "user" | "kind" | "level";
export interface Words {
  scopes: Readonly<Record<Scope, string>>;
  not: string;
}
export const searchWords = (t: (id: MessageKey) => string): Words => ({
  not: t("log.word.not"),
  scopes: {
    camera: t("log.word.camera"),
    server: t("log.word.server"),
    object: t("log.word.object"),
    user: t("log.word.user"),
    kind: t("log.word.kind"),
    level: t("log.word.level"),
  },
});

export interface Input {
  text: string;
  scope: Scope | null;
  /** «-root», «не root»: скрыть такие */
  not: boolean;
  /** Слово перед двоеточием, которого поиск не знает */
  unknown: string | null;
}
export function parseInput(raw: string, words: Words): Input {
  let text = raw.trim();
  const space = text.indexOf(" ");
  const first = text.slice(0, Math.max(space, 0)).toLowerCase();
  const not = text.startsWith("-") || (first !== "" && listed(words.not, first));
  if (not) text = (text.startsWith("-") ? text.slice(1) : text.slice(space)).trim();
  const colon = /^(\p{L}+):\s*(.*)$/u.exec(text);
  if (!colon) return { text, scope: null, not, unknown: null };
  const [, word = "", rest = ""] = colon;
  const found = Object.entries(words.scopes).find(([, list]) => listed(list, word.toLowerCase()));
  return found
    ? { text: rest, scope: found[0] as Scope, not, unknown: null }
    : { text, scope: null, not, unknown: word };
}
const listed = (list: string, word: string) => list.split(",").includes(word);
/** Ввод ждёт выбора подсказки: это ещё не текст поиска. */
export const isPending = ({ scope, not }: Input) => scope !== null || not;

export const conditionCount = (c: Conditions) =>
  FIELDS.reduce((n, f) => n + c.only[f].length + c.not[f].length, 0) +
  c.levels.length +
  c.texts.length +
  (c.span ? 1 : 0) +
  (c.place ? 1 : 0);
