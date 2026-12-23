import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { asFields } from "../schema";
import { useFieldText } from "../useFieldText";
import { cloudName, cloudOf, mailTrouble } from "./model";

/** Подпись режима оповещателя — из схемы вида: «SMTP сервер», «Облачный AxxonNet». */
export function useMailMode() {
  const fieldText = useFieldText();
  const { kinds } = useSystem();
  const schema = asFields(kinds.get("email")?.schema).properties?.["mode"] ?? {};
  return (mode: string) => fieldText.value(schema, mode);
}

/**
 * Уйдут ли письма оповещателя в режиме облака: текст предупреждения и переход к настройке, если на неё есть право.
 * via — имя оповещателя, когда предупреждение стоит не в его карточке.
 */
export function useMailWarning(domainId: string | null | undefined, mode: unknown, via?: string) {
  const t = useT();
  const go = useNav((s) => s.go);
  const modeText = useMailMode();
  const { kinds, allows } = useSystem();
  const domain = useDomains().data?.find((d) => d.uid === domainId);
  const trouble = mode === "axxonnet" ? mailTrouble(cloudOf(domain)) : null;
  if (!domain || !trouble) return null;
  const cloud = cloudName(kinds) ?? t("opt.page.cloud");
  const words = { domain: domain.name, cloud, mode: modeText("smtp") };
  return {
    text:
      via === undefined
        ? t(trouble === "disconnected" ? "cloud.mail.disconnected" : "cloud.mail.lost", words)
        : t(trouble === "disconnected" ? "cloud.mail.viaDisconnected" : "cloud.mail.viaLost", { ...words, via }),
    openText: t("cloud.mail.open", { cloud }),
    open: allows("SETTINGS_SETUP") ? () => go({ app: "sys", option: "cloud" }, { link: true }) : null,
  };
}
