import type { Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { cloudName } from "../../../form/cloud/model";
import { openCloud } from "../../../form/cloud/useMailWarning";
import { toast } from "../../../ui/toasts";

type Failed = "cloud.failed.bind" | "cloud.failed.unbind" | "cloud.failed.cancel";

/** Отказ команды облака словами. Общие слова консоли об этих кодах — про устройство и про групповую операцию. */
export function useRefusal() {
  const t = useT();
  const problemText = useProblemText();
  const { kinds } = useSystem();
  const cloud = cloudName(kinds) ?? t("opt.page.cloud");
  /** Причина, которая понятна сама; null — нужна фраза целиком */
  const known = (e: unknown) => {
    const problem = e instanceof ApiError ? e.problem : null;
    if (problem?.code === "DEVICE_OFFLINE") return t("cloud.offline.why");
    if (problem?.code !== "BUSY") return null;
    return t(
      problem.params?.["reason"] === "alreadyBound" ? "cloud.refused.alreadyBound" : "cloud.refused.inProgress",
      {
        cloud,
      },
    );
  };
  const failed = (key: Failed, domain: Unit, e: unknown) =>
    t(key, { domain: domain.name, why: known(e) ?? t("cloud.refused.reason", { reason: problemText(e) }) });
  /** Окна уже нет: говорит уведомление. С кнопкой — оно держится дольше и ведёт к строке домена */
  const say = (key: Failed, domain: Unit, e: unknown) =>
    toast(failed(key, domain, e), { label: t("cloud.mail.open", { cloud }), run: () => openCloud(domain.uid) });
  return { known, failed, say };
}
