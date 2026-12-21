import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { errorPlace, type ErrorPlace } from "../model";
import { useIssueText } from "../words";
import { refusalOf, refusedParam, refusedReason, type ParamRefusal } from "./unitParamError";
import { useUnitParamNames } from "./useUnitParamNames";

export interface SaveError {
  place: ErrorPlace;
  text: string;
  /** Отказ сервера по параметру команды единицы: его показывает поле параметра */
  refusal: ParamRefusal | null;
}
/** Сохранить правило: проверяет сервер, его отказ — у своей карточки. */
export function useSave() {
  const client = useQueryClient();
  const problemText = useProblemText();
  const issueText = useIssueText();
  const t = useT();
  const paramNames = useUnitParamNames();
  const [error, setError] = useState<SaveError | null>(null);
  // Подпись параметра по ключу: команду сам отказ не называет
  const paramName = (key: string) => [...paramNames].find(([id]) => id.endsWith(`/${key}`))?.[1] ?? key;
  const save = async <T>(run: () => Promise<T>): Promise<T | null> => {
    try {
      const saved = await run();
      setError(null);
      return saved;
    } catch (e) {
      const problem = e instanceof ApiError ? e.problem : null;
      const issue = issueCode(problem?.params?.["issue"]);
      // Цель «камера объекта из события», которую система не объявила (прототип 177)
      const named =
        issue === "target.notDeclared" && hasEventRef(problem?.params?.["issue"]) ? "target.eventRef" : issue;
      const param = refusedParam(problem?.field);
      setError({
        place: errorPlace(problem?.field, issue),
        text: param
          ? t(`rules.unit.refused.${refusedReason(problem?.params?.["reason"])}`, { name: paramName(param) })
          : issue
            ? `${problemText(e)}: ${named === "target.eventRef" ? t("rules.issue.target.notDeclaredEventRef") : issueText(issue)}`
            : problemText(e),
        refusal: refusalOf(problem?.field, problem?.params?.["reason"]),
      });
      return null;
    } finally {
      await Promise.all(["rules", "schedules"].map((key) => client.invalidateQueries({ queryKey: [key] })));
      // Экран узнаёт о прочитанном отдельной задачей. Без неё черновик сбросят раньше, чем придёт свежее правило:
      // на миг видно прежнее, и раскрытые поля нового шага сворачиваются
      await new Promise<void>((done) => {
        notifyManager.schedule(done);
      });
    }
  };
  return { save, error, clearError: () => setError(null) };
}

function issueCode(issue: unknown): string {
  return typeof issue === "object" && issue && "code" in issue && typeof issue.code === "string" ? issue.code : "";
}

function hasEventRef(issue: unknown): boolean {
  if (typeof issue !== "object" || !issue || !("params" in issue)) return false;
  const params = issue.params;
  return typeof params === "object" && !!params && "eventRef" in params && !!params.eventRef;
}
