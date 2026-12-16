import type { System } from "../core/kinds/system";
import type { AssistEvent, AssistRuleEdit, Rule, RuleContent, ScheduleWrite } from "../core/api/gen/contract.schemas";
import { contentOf, emptyRule, fitRule } from "../core/ruleContent";

/** Ссылки «@имя» на новые расписания плана. */
export function refsIn(v: unknown): string[] {
  if (typeof v === "string") return /^@./.test(v) ? [v.slice(1)] : [];
  return typeof v === "object" && v !== null ? Object.values(v).flatMap(refsIn) : [];
}
/** Вместо «@имя» — id созданного. */
export function withIds<T>(v: T, ids: ReadonlyMap<string, string>): T {
  return JSON.parse(JSON.stringify(v), (_, x: unknown) =>
    typeof x === "string" && x.startsWith("@") ? (ids.get(x.slice(1)) ?? x) : x,
  ) as T;
}

/** Окна обслуживания заменили режимы: окон и расписаний только для них консоль не заводит. null — больше ничего нет. */
export function withoutWindows(m: AssistEvent): AssistEvent | null {
  const { rules } = m;
  if (!rules?.some((e) => e.table === "windows")) return m;
  const used = (table: AssistRuleEdit["table"]) =>
    new Set(rules.filter((e) => e.table === table).flatMap((e) => refsIn(e.body)));
  const [byWindow, byRule] = [used("windows"), used("scenarios")];
  const kept = rules.filter((e) => {
    const ref = e.table === "schedules" ? (e.ref ?? "") : "";
    return e.table !== "windows" && !(byWindow.has(ref) && !byRule.has(ref));
  });
  return kept.length ? { ...m, rules: kept } : null;
}

/** Правило после записи. Новое работать само не начинает: «Только журнал» или выключено, что бы ни пришло в плане. */
export function ruleAfter(
  edit: AssistRuleEdit,
  before: Rule | null,
  today: string,
  has: System["ruleField"],
): RuleContent {
  // Тело — поля правила словами контракта, остальное проверит сервер
  const body = edit.body as Partial<RuleContent>;
  if (before) return fitRule(contentOf({ ...before, ...body }), has);
  const off = body.enabled === false;
  return fitRule(
    {
      ...emptyRule(body.start ?? "event", body.name ?? ""),
      ...body,
      enabled: !off,
      logOnly: !off,
      logOnlySince: off ? null : today,
    },
    has,
  );
}
export const scheduleOf = (edit: AssistRuleEdit) => edit.body as unknown as ScheduleWrite;

/** День по часам системы: ГГГГ-ММ-ДД. */
export const dayIn = (timeZone: string, at: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(new Date(at));
