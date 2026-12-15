import { useQuery } from "@tanstack/react-query";
import { testRule } from "../../../core/api/gen/contract";
import type { Rule, RuleFireChecksItem } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { contentOf } from "../model";
import { traceUnits, useTraceText } from "../useTraceText";
import { useUnits, type RuleWords } from "../words";

/** Что помешает запуску сейчас: условия и связь проверяет сервер пробным запуском, как вручную. */
export function useTrial(rule: Rule, words: RuleWords) {
  const { can } = useSystem();
  const { data } = useQuery({
    queryKey: ["rules", rule.id, "trial"],
    enabled: can("testRule"),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: () =>
      testRule({
        ruleId: rule.id,
        rule: { ...contentOf(rule), start: "manual", triggers: [], windowSec: 0, runMode: "manual", runAt: null },
        events: [],
        at: null,
        branches: {},
        log: false,
      }),
  });
  const units = useUnits(data ? traceUnits([data]) : []);
  const text = useTraceText(words, units);
  /** Проверка без слова «Условие» */
  const tail = (c: RuleFireChecksItem) => text.check(c).replace(/^[^:«»]+:\s*/, "");
  const unmet = (data?.checks ?? [])
    .filter((c) => !c.ok && c.code === "cond")
    .map((c) => {
      const why = text.message(c.reason);
      return tail(c) + (why && ` (${why})`);
    });
  const failed = (data?.steps ?? []).filter((s) => s.state === "fail").map((s) => text.message(s.reason));
  return { unmet, down: [...new Set(failed)].filter(Boolean), tail };
}
