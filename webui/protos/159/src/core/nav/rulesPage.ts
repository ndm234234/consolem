import type { RuleStart } from "../api/gen/contract.schemas";
import type { Place } from "./link";

/** Что создают в консоли правилом. Сценарий (work) создают своей карточкой */
export type NewStart = Exclude<RuleStart, "work">;

/** Страница раздела «Автоматизация»: правило, новое правило, обзор, режимы, расписание… */
export type Page =
  | { type: "overview" | "modes" | "days" | "between" | "newSchedule" }
  | { type: "rule" | "schedule"; id: string }
  /** Прототип 159: сценарий работы, его часть из библиотеки и вся библиотека */
  | { type: "scenario" | "part"; id: string }
  | { type: "library" }
  /**
   * from — шаблон или копируемое правило, unit — объект, который сразу встаёт в правило,
   * seed — его событие или действие (motion, io.input, output, record), когда выбран шаблон
   */
  | { type: "new"; start: NewStart; from: string; unit?: string; seed?: string };

const SIMPLE = ["overview", "modes", "days", "between", "newSchedule", "library"] as const;

/** Страница — в поле option места: история «Назад» и «Вперёд» ходит по страницам раздела. */
export function parsePage(option: string | undefined): Page {
  const [type = "", a = "", b = "", unit, seed] = (option ?? "").split("|");
  const simple = SIMPLE.find((s) => s === type);
  if (simple) return { type: simple };
  if ((type === "rule" || type === "schedule") && a) return { type, id: a };
  if ((type === "scenario" || type === "part") && a) return { type, id: a };
  if (type === "new" && (a === "event" || a === "schedule" || a === "manual"))
    return { type, start: a, from: b, ...(unit && { unit }), ...(unit && seed && { seed }) };
  return { type: "overview" };
}
export function pageOption(p: Page): string {
  switch (p.type) {
    case "rule":
    case "schedule":
    case "scenario":
    case "part":
      return `${p.type}|${p.id}`;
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
