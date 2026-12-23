import { createContext } from "react";
import type { RuleContent, RuleStep } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { branchesOf } from "./model";
import { useProblems } from "./ruleIssue";
import { stepNumber } from "./scheme/types";
import type { RuleWords } from "./words";

/** Что не так с пунктом списка, по его адресу: «start», «when:0», «cond:1», «then:3Б.2» (scheme/Row.tsx) */
export const RowProblems = createContext<ReadonlyMap<string, string>>(new Map());

/** Причины по адресам строк: те же, что у узлов схемы. */
export function useRowProblems(content: RuleContent, selfId: string | null, words: RuleWords) {
  const t = useT();
  const { start, triggers, conditions, steps } = useProblems(words, [content]).items(content, selfId);
  const out = new Map<string, string>();
  const put = (at: string, problem: string | undefined) => problem && out.set(at, problem);
  // Чего не хватает событиям, говорит карточка «Если»: своей строки у запуска по событию нет
  if (content.start === "schedule") put("start", start);
  triggers.forEach((x, i) => put(`when:${String(i)}`, x));
  conditions.forEach((x, i) => put(`cond:${String(i)}`, x));
  const walk = (list: readonly RuleStep[], prefix: string) => {
    list.forEach((s, i) => {
      const path = `${prefix}${String(i)}`;
      put(`then:${stepNumber(path, (b) => t(`rules.branch.letter.${b}`))}`, steps.get(s));
      for (const [key, inner] of branchesOf(s)) walk(inner, `${path}.${key}.`);
    });
  };
  walk(content.steps, "");
  return out;
}
