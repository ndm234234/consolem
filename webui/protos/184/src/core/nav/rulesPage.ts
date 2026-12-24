import type { RuleStart } from "../api/gen/contract.schemas";
import type { Place } from "./link";

/** Как запускают новое правило. Сценарий (work) создают своей страницей: newWork */
export type NewStart = Exclude<RuleStart, "work">;

/** Что создают для сценариев: сценарий или задание. from — uid копируемого объекта */
export type NewWorkKind = "scenario" | "task";

/** Страница раздела «Автоматизация»: правило, новое правило, обзор, настройки, режимы, расписание, документы… */
export type Page =
  | {
      type:
        | "overview"
        | "settings"
        | "modes"
        | "days"
        | "between"
        | "newSchedule"
        | "tasks"
        | "scripts"
        | "documents"
        | "newDocument";
    }
  | { type: "rule" | "schedule" | "document"; id: string }
  /** id — uid объекта: задание; сценарий, у которого нет хода (с ходом он — страница своего правила) */
  | { type: "task" | "script" | "scenario"; id: string }
  /**
   * from — шаблон или копируемое правило, unit — объект, который сразу встаёт в правило,
   * seed — его событие или действие (motion, io.input, output, record, unit), когда выбран шаблон
   */
  | { type: "newWork"; what: NewWorkKind; from: string }
  | { type: "new"; start: NewStart; from: string; unit?: string; seed?: string };

const SIMPLE = [
  "overview",
  "settings",
  "modes",
  "days",
  "between",
  "newSchedule",
  "tasks",
  "scripts",
  "documents",
  "newDocument",
] as const;
const WITH_ID = ["rule", "schedule", "task", "script", "scenario", "document"] as const;

/** Страница — в поле option места: история «Назад» и «Вперёд» ходит по страницам раздела. */
export function parsePage(option: string | undefined): Page {
  const [type = "", a = "", b = "", unit, seed] = (option ?? "").split("|");
  const simple = SIMPLE.find((s) => s === type);
  if (simple) return { type: simple };
  const named = WITH_ID.find((s) => s === type);
  if (named && a) return { type: named, id: a };
  if (type === "new" && (a === "event" || a === "schedule" || a === "manual"))
    return { type, start: a, from: b, ...(unit && { unit }), ...(unit && seed && { seed }) };
  if (type === "newWork" && (a === "scenario" || a === "task")) return { type, what: a, from: b };
  return { type: "overview" };
}
export function pageOption(p: Page): string {
  switch (p.type) {
    case "rule":
    case "schedule":
    case "task":
    case "script":
    case "scenario":
    case "document":
      return `${p.type}|${p.id}`;
    case "newWork":
      return `newWork|${p.what}|${p.from}`;
    case "new":
      return `new|${p.start}|${p.from}${p.unit ? `|${p.unit}${p.seed ? `|${p.seed}` : ""}` : ""}`;
    default:
      return p.type;
  }
}
export const pagePlace = (p: Page, tab?: string): Place => ({
  app: "rules",
  option: pageOption(p),
  ...(tab !== undefined && { tab }),
});

/** Список скриптов: его поиск и фильтр помнят по этому имени. Карточка сервера ставит фильтр сама. */
export const SCRIPTS_LIST = "rules:scripts";

/** Событие объекта строкой страницы: «other:detectorKind=fire». */
export const seedOf = ({ from = "", match = {} }: { from?: string; match?: Record<string, string> }) => {
  const more = Object.entries(match).map(([key, v]) => `${key}=${encodeURIComponent(v)}`);
  return more.length ? `${from}:${more.join(",")}` : from;
};
export function parseSeed(seed: string): { from: string; match: Record<string, string> } {
  const [from = "", more = ""] = seed.split(":");
  const match = more ? more.split(",").map((x) => x.split("=")) : [];
  return { from, match: Object.fromEntries(match.map(([key = "", v = ""]) => [key, decodeURIComponent(v)])) };
}
