import { useCallback } from "react";
import { ApiError } from "../api/problem";
import { useT } from "./I18n";
import { useProblemText } from "./useProblemText";
import { useWord } from "./useWord";

/** Отказ сервера; у правила — и что в нём не так: код проверки (params.issue) словами. */
export function useRefusalText() {
  const t = useT();
  const word = useWord();
  const problemText = useProblemText();
  return useCallback(
    (error: unknown) => {
      const issue = issueOf(error);
      return issue
        ? t("queue.ruleRefused", { reason: word(`rules.issue.${issue}`, t("rules.issue.other", { code: issue })) })
        : problemText(error);
    },
    [t, word, problemText],
  );
}
function issueOf(error: unknown): string | undefined {
  const issue = error instanceof ApiError ? error.problem?.params?.["issue"] : undefined;
  return typeof issue === "object" && issue && "code" in issue && typeof issue.code === "string"
    ? issue.code
    : undefined;
}
