import type { ObjectMode, Rule } from "../../../core/api/gen/contract.schemas";

export interface Use {
  type: "rule" | "mode";
  id: string;
  name: string;
}
/** Где используется расписание: режимы и правила. Ссылка правила бывает в условии и в параметрах шага. */
export function usesOf(id: string, rules: readonly Rule[], modes: readonly ObjectMode[]): Use[] {
  const used = (r: Rule) => JSON.stringify([r.conditions, r.steps]).includes(`"scheduleId":"${id}"`);
  return [
    ...modes.filter((m) => m.scheduleId === id).map((m): Use => ({ type: "mode", id: m.id, name: m.name })),
    ...rules.filter(used).map((r): Use => ({ type: "rule", id: r.id, name: r.name })),
  ];
}
