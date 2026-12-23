import type { Reference, RuleContent } from "../../../core/api/gen/contract.schemas";
import { MAIN_VARS } from "../catalog";
import type { RuleWords } from "../words";

export type Var = NonNullable<Reference["templateVars"]>[number];
/** Группы списка переменных, по порядку */
export const VAR_GROUPS = ["main", "event", "source", "time", "export", "check"] as const;
export type VarGroup = (typeof VAR_GROUPS)[number];

/** Место текста: от него зависит, у каких переменных будет значение. */
export interface VarPlace {
  content: Pick<RuleContent, "start" | "triggers">;
  words: Pick<RuleWords, "eventKinds">;
  /** Код действия, в тексте которого стоит переменная; у вопроса оператору его нет */
  action?: string | undefined;
  /** Проверки, в ветках которых лежит шаг */
  checks: readonly string[];
}

export const varGroup = (v: Var): VarGroup => {
  if (MAIN_VARS.test(v.name)) return "main";
  if (v.checks) return "check";
  if (v.actions) return "export";
  if (v.events) return "event";
  if (v.kinds) return "source";
  return v.format ? "time" : "main";
};

/** Есть ли у переменной значение в этом месте. Событий несколько — хватает одного подходящего. */
export function varFits(v: Var, { content, words, action, checks }: VarPlace): boolean {
  // Есть и у правила без события: его запускает другое правило, и событие тогда — от того правила
  if (MAIN_VARS.test(v.name)) return true;
  if (v.checks) return v.checks.some((c) => checks.includes(c));
  if (v.actions) return action !== undefined && v.actions.includes(action);
  if (!v.events && !v.kinds) return true;
  return (
    content.start === "event" &&
    content.triggers.some(
      (x) =>
        (!v.events || v.events.includes(x.event)) &&
        (!v.kinds || words.eventKinds(x).some((kind) => v.kinds?.includes(kind))),
    )
  );
}

const USED = /\{([^{}]+)\}/g;
/** Имя без формата времени: {dateTime@%Y@} → dateTime */
const bare = (name: string) => name.split("@")[0] ?? "";
const usedIn = (text: string) => [...text.matchAll(USED)].flatMap((m) => m[1] ?? []);

/** Известные переменные текста, у которых здесь нет значения. О переменных проверки говорит ошибка шага. */
export const misfits = (text: string, vars: readonly Var[], place: VarPlace): string[] => [
  ...new Set(
    usedIn(text)
      .map(bare)
      .filter((name) => vars.some((v) => v.name === name && !v.checks && !varFits(v, place))),
  ),
];
/** В тексте есть время без своего формата: первая такая переменная */
export const plainTime = (text: string, vars: readonly Var[]): string | undefined =>
  usedIn(text).find((name) => vars.some((v) => v.name === name && v.format));
const CODES: Readonly<Record<string, (d: Date) => number>> = {
  Y: (d) => d.getFullYear(),
  m: (d) => d.getMonth() + 1,
  d: (d) => d.getDate(),
  H: (d) => d.getHours(),
  M: (d) => d.getMinutes(),
  S: (d) => d.getSeconds(),
};
/** Время со своим форматом — таким, каким оно встанет в текст: {dateTime@%d.%m.%Y@} → 23.12.2026 */
export const fillTimes = (text: string, vars: readonly Var[], at: Date): string =>
  text.replace(USED, (whole, name: string) => {
    const [id, format] = name.split("@");
    if (!format || !vars.some((v) => v.name === id && v.format)) return whole;
    return format.replace(/%([A-Za-z])/g, (code, key: string) => {
      const part = CODES[key];
      return part ? String(part(at)).padStart(2, "0") : code;
    });
  });
/** Вместо переменных без образца — их пояснения: «‹Распознанный номер автомобиля›» */
export const fillLabels = (text: string, vars: readonly Var[], label: (v: Var) => string): string =>
  text.replace(USED, (whole, name: string) => {
    const found = vars.find((v) => v.name === bare(name));
    return found ? `‹${label(found)}›` : whole;
  });
