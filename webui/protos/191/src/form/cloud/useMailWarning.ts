import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { cloudName, cloudOf, mailTrouble } from "./model";

/** Уйдут ли письма оповещателя в режиме облака: текст предупреждения и переход к настройке, если на неё есть право. */
export function useMailWarning(domainId: string | null | undefined, mode: unknown) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { kinds, allows } = useSystem();
  const domain = useDomains().data?.find((d) => d.uid === domainId);
  const trouble = mode === "axxonnet" ? mailTrouble(cloudOf(domain)) : null;
  if (!domain || !trouble) return null;
  return {
    text: t(trouble === "disconnected" ? "cloud.mail.disconnected" : "cloud.mail.lost", {
      domain: domain.name,
      cloud: cloudName(kinds) ?? t("opt.page.cloud"),
    }),
    open: allows("SETTINGS_SETUP") ? () => go({ app: "sys", option: "cloud" }, { link: true }) : null,
  };
}
