import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import { shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { cloudName } from "../../../form/cloud/model";
import { useMailWarning } from "../../../form/cloud/useMailWarning";

const DOWN = { email: "rules.via.mail.down", sms: "rules.via.sms.down" } as const;
interface Props {
  /** Вид оповещателя: письмо или SMS */
  kind: "email" | "sms";
  /** Выбранный в действии; пусто — первый этого вида, как берёт его сервер */
  notifier: string;
}
/**
 * Через какой оповещатель уходит письмо или SMS и уйдёт ли: режим («облачный AxxonNet» или SMTP-сервер), шлюз SMS,
 * «не задан SMTP-сервер», нет связи (68cef2e5).
 */
export function MailVia({ kind, notifier }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { kinds } = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "rules", "mailVia", kind, notifier],
    enabled: kinds.has(kind),
    // Выбрали другой оповещатель: строка меняется на месте, поля под ней не прыгают
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [via] = (await listUnits(notifier ? { ids: notifier, limit: 1 } : { kind, limit: 1 })).items;
      if (!via) return null;
      const server = via.properties["serverId"];
      const host = typeof server === "string" ? ((await listUnits({ ids: server, limit: 1 })).items[0] ?? null) : null;
      return { via, host };
    },
    staleTime: 60_000,
  });
  // С черновиком: то, что человек уже сменил в карточке оповещателя, но ещё не применил
  const draft = useDrafts((s) => (data ? s.drafts[data.via.uid] : undefined));
  const value = (name: string) => data && shown(data.via, draft, ["properties", name]);
  const mode = value("mode");
  const product = cloudName(kinds);
  const warning = useMailWarning(data?.via.domainId, mode, data?.via.name);
  if (!data) return null;
  const { via, host } = data;
  const name = via.name;
  const address = value("smtp");
  const smtp = typeof address === "string" ? address.trim() : "";
  const down =
    host?.status?.link === "offline"
      ? t(DOWN[kind], { name: host.name, why: "offline" })
      : via.status?.link === "offline"
        ? t(DOWN[kind], { name, why: "offline" })
        : value("enabled") === false
          ? t(DOWN[kind], { name, why: "off" })
          : "";
  const gateway = value("gateway");
  const smsBy = typeof gateway === "string" ? gateway.trim() : "";
  const unset = kind === "sms" ? !smsBy : mode === "smtp" && !smtp;
  // Нет связи, выключен, нет SMTP — причины важнее облака
  const cloud = down || unset ? null : warning;
  const text = down
    ? down
    : kind === "sms"
      ? smsBy
        ? t("rules.via.sms", { name, gateway: smsBy })
        : t("rules.via.sms.noGateway", { name })
      : unset
        ? t("rules.via.noSmtp", { name })
        : cloud
          ? cloud.text
          : mode === "smtp"
            ? t("rules.via.smtp", { name, smtp })
            : mode === "axxonnet"
              ? product
                ? t("cloud.mail.via", { via: name, cloud: product })
                : t("rules.via.cloud", { name })
              : t("rules.via.plain", { name });
  return (
    <div className={`rl-f sub rl-via${down || unset || cloud ? " bad" : ""}`}>
      {text}{" "}
      {cloud?.open && (
        <>
          <button type="button" className="lk" onClick={cloud.open}>
            {cloud.openText}
          </button>{" "}
        </>
      )}
      <button type="button" className="lk" onClick={() => go({ app: "hw", node: via.uid, tab: "gen" }, { link: true })}>
        {t("rules.via.open")}
      </button>
    </div>
  );
}
