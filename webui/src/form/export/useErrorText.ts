import type { ExportGrant, Problem } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { NUMBERS } from "./order";

const LIMITS = ["maxCameras", "maxPeriods", "maxTotalSec", "maxFileMbMax", "maxActivePerUser"] as const;

/** Отказ заказа словами. */
export function useErrorText(grant?: ExportGrant) {
  const t = useT();
  const problemText = useProblemText();
  return (problem: Problem): string => {
    const { code, field = "", params = {} } = problem;
    switch (code as string) {
      case "PASSWORD_REQUIRED":
        return t("exp.err.password");
      case "NO_RECORDING":
        return t(field === "/at" ? "exp.err.noFrame" : "exp.err.noRecording");
      case "LIMIT_EXCEEDED": {
        const limit = LIMITS.find((l) => l === params["limit"]);
        return limit ? t(`exp.err.${limit}`, { n: Number(params["max"]) }) : problemText(problem);
      }
      case "PERMISSION_DENIED":
        if (params["reason"] === "privacy" && grant?.refusal) return grant.refusal;
        return t(/^\/cameras\/\d+$/.test(field) ? "exp.err.noCameraRight" : "exp.err.noRight");
      case "DEVICE_OFFLINE":
        return t("exp.err.offline");
      case "OTHER_CLUSTER":
        return t("exp.err.cluster");
      case "VALIDATION_FAILED":
        if (field === NUMBERS.speed) return t("exp.err.speed");
        if (field === NUMBERS.maxFps) return t("exp.err.maxFps");
        if (field === NUMBERS.alpha) return t("exp.err.alpha");
        if (field === NUMBERS.maxFile && params["max"] !== undefined)
          return t("exp.err.maxFile", { n: Number(params["max"]) });
        if (field.endsWith("area")) return t("exp.err.area");
        if (field.endsWith("/to")) return t("exp.err.to");
        if (field.endsWith("/from")) return t("exp.err.from");
        return t(field === "/periods" ? "exp.err.periods" : field === "/at" ? "exp.err.at" : "exp.err.field");
      case "NOT_SUPPORTED":
        return t(field === "/cameras" ? "exp.err.oneCamera" : "exp.err.notSupported");
      case "BUSY":
        return t("exp.err.busy");
      case "EXPORT_EXPIRED":
        return t("exp.err.expired");
      case "SUPERVISOR_REQUIRED":
        return t("exp.err.supervisor");
      case "SUPERVISOR_REJECTED":
        return t("exp.err.supervisorWrong");
      default:
        return problemText(problem);
    }
  };
}
