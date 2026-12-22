import type { AgtCliSession, AgtOverviewData, AiAccount, GitAccount } from "./types";

// ЗАГЛУШКА прототипа 186: варианты и состояния для показа владельцу. При переносе файл удаляют.
// ?names=one — одна страница «Настройки агентов» вместо «Подключения к ИИ и Git» и «Навыки»
// ?now=calm — ничего не требует внимания; ?now=busy — все виды сбоев сразу
const param = (name: string) => new URLSearchParams(globalThis.location.search).get(name);
export const onePage = () => param("names") === "one";
export const calmStub = () => param("now") === "calm";
const busyStub = () => param("now") === "busy";

const session = (id: string, name: string, state: "failed" | "waiting_account", why: string): AgtCliSession => ({
  id,
  name,
  role: "writer",
  engine: "claude",
  state,
  why,
  usage: [0, 0, 0],
  feed: [],
});

export function stageOverview(data: AgtOverviewData): AgtOverviewData {
  if (calmStub())
    return {
      ...data,
      questions: [],
      works: data.works.filter((w) => w.state !== "waiting"),
      cli_sessions: data.cli_sessions.map((s) => ({
        ...s,
        feed: s.feed.map((it) => (it.t === "ask" ? { ...it, answer: "allow" as const } : it)),
      })),
    };
  if (busyStub())
    return {
      ...data,
      cli_sessions: [
        ...data.cli_sessions,
        session("cli-w51", "Исполнитель w-51 (writer)", "failed", "процесс claude завершился с кодом 137"),
        session("cli-w52", "Исполнитель w-52 (critic)", "waiting_account", "обе учётки Anthropic заняты"),
      ],
    };
  return data;
}
export const stageAi = (list: readonly AiAccount[]): readonly AiAccount[] =>
  busyStub() ? list.map((a, i) => (i ? a : { ...a, state: "ready", last_error: "HTTP 401 invalid x-api-key" })) : list;
export const stageGit = (list: readonly GitAccount[]): readonly GitAccount[] =>
  busyStub()
    ? list.map((a, i) => (i ? { ...a, last_probe_ok: false, last_error: "remote: HTTP Basic: Access denied" } : a))
    : list;
