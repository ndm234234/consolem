import type {
  AssistLearnLink,
  AssistEvent,
  AssistExport,
  AssistFoundFilter,
  AssistPlanItem,
  AssistRuleEdit,
} from "../core/api/gen/contract.schemas";
import { uuid } from "../core/uuid";

export interface Found {
  id: string;
  text: string;
  ids?: string[];
  filter?: AssistFoundFilter;
  total?: number;
  truncated?: boolean;
  conditions: string[];
  /** Команда над отобранным: её выполняет человек */
  action?: string;
}
export interface Plan {
  id: string;
  summary: string;
  items?: AssistPlanItem[];
  rules?: AssistRuleEdit[];
  order?: AssistExport;
}
interface FileName {
  name: string;
  size: number;
}
export interface ResultRow {
  name: string;
  ok: boolean;
  text: string;
}
type Words<T extends string> = T extends string ? { type: T; text: string } : never;
/** Строка ленты. past — план, который уже не применить. */
export type Entry =
  | { type: "user"; text: string; files?: FileName[] }
  | Words<"ask" | "answer" | "past" | "info" | "error">
  | { type: "found"; found: Found }
  | { type: "plan"; plan: Plan }
  | { type: "learn"; links: AssistLearnLink[] }
  | { type: "result"; rows: ResultRow[] };

export interface Chat {
  id: string;
  title: string;
  /** Когда спросили, мс */
  at: number;
  entries: readonly Entry[];
  /** Ответ пришёл, а его не видели */
  unread: boolean;
  /** В разговоре пароль: в браузере от него остаётся только след */
  secret: boolean;
  /** Строка сервера: вернуть её со следующей репликой */
  context: string | null;
  /** Кто дал context: служба демо-страницы или бэкенд */
  fromService: boolean;
  /** Страница перезагрузилась посреди хода: ответ пропал */
  lost: boolean;
  /** Ход: что ассистент делает сейчас */
  turn: { line: string; abort: AbortController } | null;
  /** План правил записывается */
  saving: boolean;
  draft: string;
  files: readonly File[];
  /** id загруженных файлов последней реплики: нужны и ответу на вопрос о них */
  fileIds: readonly string[];
  secrets: readonly string[];
  /** Служба демо-страницы недоступна: можно уйти на заглушку */
  down: boolean;
  /** Человек сам выбрал заглушку */
  stub: boolean;
}

export const newChat = (): Chat => ({
  id: uuid(),
  title: "",
  at: Date.now(),
  entries: [],
  unread: false,
  secret: false,
  context: null,
  fromService: false,
  lost: false,
  turn: null,
  saving: false,
  draft: "",
  files: [],
  fileIds: [],
  secrets: [],
  down: false,
  stub: false,
});

const wasAsked = (c: Chat) => c.entries.length > 0 || c.secret;
export const isEmpty = (c: Chat) => !wasAsked(c) && !c.turn && !c.draft.trim() && !c.files.length;

/** Ответ на последнюю реплику человека. */
export function lastTurn({ entries }: Pick<Chat, "entries">): readonly Entry[] {
  return entries.slice(entries.findLastIndex((e) => e.type === "user") + 1);
}
export function lastRequest({ entries }: Pick<Chat, "entries">): string {
  const last = entries.findLast((e) => e.type === "user");
  return last?.text ?? "";
}
type Of<T extends Entry["type"]> = Extract<Entry, { type: T }>;
export function current<T extends Entry["type"]>(chat: Pick<Chat, "entries">, type: T): Of<T> | null {
  return lastTurn(chat).findLast((e): e is Of<T> => e.type === type) ?? null;
}

type ChatState = "run" | "wait" | "err" | "ready" | "";
export function stateOf(chat: Chat): ChatState {
  if (chat.turn) return "run";
  if (!chat.unread) return "";
  if (current(chat, "ask") || current(chat, "plan")) return "wait";
  return chat.lost || current(chat, "error") ? "err" : "ready";
}
/** Что говорит кнопка в шапке: готовое важнее идущего, на него пора смотреть. */
export function headState(chats: readonly Chat[]): ChatState {
  const states = chats.map(stateOf);
  return (["wait", "err", "ready", "run"] as const).find((s) => states.includes(s)) ?? "";
}

const bare = ({ body }: AssistRuleEdit) => (typeof body["name"] === "string" ? body["name"] : "");
const namesOf = ({ items, rules }: Plan, nameOf: typeof bare) => [
  ...(items ?? []).map((i) => i.name),
  ...(rules ?? []).map((r) => nameOf(r)).filter(Boolean),
];
/** План становится строкой ленты: применить его уже нельзя. */
export function closePlans(entries: readonly Entry[], nameOf = bare): Entry[] {
  return entries.map((e) =>
    e.type === "plan"
      ? {
          type: "past",
          text: [e.plan.summary, ...namesOf(e.plan, nameOf).map((n) => `· ${n}`)].filter(Boolean).join("\n"),
        }
      : e,
  );
}

/** Что добавляет в ленту сообщение хода. Ход работы и ошибку показывают иначе. */
export function entryOf(m: AssistEvent): Entry | null {
  const text = m.text ?? "";
  switch (m.type) {
    case "question":
      return { type: "ask", text };
    case "answer":
      return { type: "answer", text };
    case "refused":
      return { type: "error", text };
    case "found": {
      const { ids, filter, total, truncated, action, conditions = [] } = m;
      return {
        type: "found",
        found: {
          id: uuid(),
          text,
          conditions,
          ...(ids && { ids }),
          ...(filter && { filter }),
          ...(total !== undefined && { total }),
          ...(truncated && { truncated }),
          ...(action && { action }),
        },
      };
    }
    case "plan":
      return {
        type: "plan",
        plan: {
          id: uuid(),
          summary: m.summary ?? "",
          ...(m.items?.length && { items: m.items }),
          ...(m.rules?.length && { rules: m.rules }),
          ...(m.export && { order: m.export }),
        },
      };
    default:
      return null;
  }
}

// И слова просьбы, и ответ на вопрос о пароле — сам пароль. Ключ доступа — то же самое
const PASSWORD =
  /парол|(?<![а-яё])пасс(?![а-яё])|секрет|токен|ключ[а-яё]* (доступ|api)|passw|\bpwd\b|secret|token|bearer|(api|access)[ _-]?(key|ключ)/i;
export const hasPassword = (text: string) => PASSWORD.test(text);
export const aboutPassword = ({ entries }: Pick<Chat, "entries">) =>
  entries.some((e) => "text" in e && hasPassword(e.text));

/** Что остаётся в браузере после перезагрузки. */
export type SavedChat = Pick<
  Chat,
  "id" | "title" | "at" | "entries" | "unread" | "secret" | "context" | "fromService" | "lost"
>;
const KEEP = 30;
export function toSave(chats: readonly Chat[]): SavedChat[] {
  return chats
    .filter(wasAsked)
    .slice(0, KEEP)
    .map(({ id, title, at, entries, unread, secret, context, fromService, lost, turn }) => ({
      ...{ id, at, unread, secret, lost: lost || turn !== null },
      ...(secret
        ? { title: "", entries: [], context: null, fromService: false }
        : { title, entries: closePlans(entries), context, fromService }),
    }));
}
export const fromSaved = (saved: SavedChat): Chat => ({
  ...newChat(),
  ...saved,
  unread: saved.unread || saved.lost,
});
