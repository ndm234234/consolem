import { queryOptions } from "@tanstack/react-query";
import { listRuleVersions, listRules } from "./api/gen/contract";
import type { Rule } from "./api/gen/contract.schemas";

/** Все правила системы. На экран — rulesQuery; этот — для записи и для вопроса «кто этим пользуется». */
export const allRulesQuery = queryOptions({
  // Первое слово — как в core/units/liveUpdates.ts: поток событий перечитывает по нему
  queryKey: ["rules"],
  queryFn: async () => (await listRules()).items.toSorted((a, b) => a.order - b.order),
});
/** Сценарии задач (start: work) консоль не показывает: их экраны — не её дело (docs/react-decisions.md). */
export const shownRules = (rules: readonly Rule[]) => rules.filter((r) => r.start !== "work");
/** Правила: их читают и раздел автоматизации, и карточки. В кэше — все правила, из него берут через shownRules. */
export const rulesQuery = queryOptions({ ...allRulesQuery, select: shownRules });

/** Пометка «отмена»: номер отменяемой версии — сервер уберёт её из истории, если она последняя. */
export async function undoNote(ruleId: string) {
  const versions = await listRuleVersions(ruleId).catch(() => null);
  const number = Math.max(0, ...(versions?.items.map((v) => v.number) ?? []));
  return { code: "undo" as const, params: { number } };
}
