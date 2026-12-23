import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";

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
  if (!data) return null;
  const { via, host } = data;
  const name = via.name;
  const mode = via.properties["mode"];
  const smtp = typeof via.properties["smtp"] === "string" ? via.properties["smtp"] : "";
  const down =
    host?.status?.link === "offline"
      ? t(DOWN[kind], { name: host.name, why: "offline" })
      : via.status?.link === "offline"
        ? t(DOWN[kind], { name, why: "offline" })
        : via.properties["enabled"] === false
          ? t(DOWN[kind], { name, why: "off" })
          : "";
  const gateway = typeof via.properties["gateway"] === "string" ? via.properties["gateway"] : "";
  const noSmtp = kind === "sms" ? !gateway : mode === "smtp" && !smtp;
  const text = down
    ? down
    : kind === "sms"
      ? gateway
        ? t("rules.via.sms", { name, gateway })
        : t("rules.via.sms.noGateway", { name })
      : noSmtp
        ? t("rules.via.noSmtp", { name })
        : mode === "smtp"
          ? t("rules.via.smtp", { name, smtp })
          : mode === "axxonnet"
            ? t("rules.via.cloud", { name })
            : t("rules.via.plain", { name });
  return (
    <div className={`rl-f sub rl-via${down || noSmtp ? " bad" : ""}`}>
      {text}{" "}
      <button type="button" className="lk" onClick={() => go({ app: "hw", node: via.uid, tab: "gen" }, { link: true })}>
        {t("rules.via.open")}
      </button>
    </div>
  );
}
