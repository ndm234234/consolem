import { useCallback } from "react";
import { useT } from "../core/i18n/I18n";
import type { ProblemError } from "../core/api/gen/contract.schemas";
import { useProblemText } from "../core/i18n/useProblemText";

/** Отказ проверки поля словами. */
export function useFieldError() {
  const t = useT();
  const problemText = useProblemText();
  return useCallback(
    (error: ProblemError): string => {
      const params: Record<string, unknown> = { ...error.params };
      // Сервер знает больше схемы: поле обязательно при другом значении (файл включённого нейрофильтра, ключ шифрования)
      const reason = params["keyword"] === undefined ? params["reason"] : null;
      if (reason === "required" || reason === "keyRequired") return t("field.required");
      const limit = typeof params["limit"] === "number" ? params["limit"] : "";
      switch (params["keyword"]) {
        case "maximum":
        case "maxItems":
          return t("field.max", { limit });
        case "exclusiveMaximum":
          return t("field.less", { limit });
        case "minimum":
        case "minItems":
          return t("field.min", { limit });
        case "exclusiveMinimum":
          return t("field.greater", { limit });
        case "maxLength":
          return t("field.maxLength", { limit });
        case "minLength":
          return t("field.minLength", { limit });
        case "pattern":
          return t("field.pattern");
        case "required":
          return t("field.required");
        case "enum":
          return t("field.enum");
        case "format":
          return params["format"] === "file" ? t("tpl.fileExpired") : problemText(error);
        case "type":
          return t("field.type");
        case "additionalProperties":
          return t("field.notHere");
        default:
          return problemText(error);
      }
    },
    [t, problemText],
  );
}
