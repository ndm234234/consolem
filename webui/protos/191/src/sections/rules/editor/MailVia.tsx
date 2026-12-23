import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import { shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { useMailWarning } from "../../../form/cloud/useMailWarning";

/**
 * Через какой оповещатель уходит письмо и уйдёт ли оно: режим («облачный AxxonNet» или SMTP-сервер), «не задан
 * SMTP-сервер», нет связи (68cef2e5). Оповещатель — первый из системы, как берёт его старая консоль.
 */
export function MailVia() {
  const t = useT();
  const go = useNav((s) => s.go);
  const { kinds } = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "rules", "mailVia"],
    enabled: kinds.has("email"),
    queryFn: async () => {
      const [via] = (await listUnits({ kind: "email", limit: 1 })).items;
      if (!via) return null;
      const server = via.properties["serverId"];
      const host = typeof server === "string" ? ((await listUnits({ ids: server, limit: 1 })).items[0] ?? null) : null;
      return { via, host };
    },
    staleTime: 60_000,
  });
  // С черновиком: режим, который человек уже сменил, но ещё не применил
  const drafted = useDrafts((s) => data && shown(data.via, s.drafts[data.via.uid], ["properties", "mode"]));
  const warning = useMailWarning(data?.via.domainId, drafted, data?.via.name);
  if (!data) return null;
  const { via, host } = data;
  const name = via.name;
  const mode = via.properties["mode"];
  const smtp = typeof via.properties["smtp"] === "string" ? via.properties["smtp"] : "";
  const down =
    host?.status?.link === "offline"
      ? t("rules.via.down", { name: host.name, why: "offline" })
      : via.status?.link === "offline"
        ? t("rules.via.down", { name, why: "offline" })
        : via.properties["enabled"] === false
          ? t("rules.via.down", { name, why: "off" })
          : "";
  const noSmtp = mode === "smtp" && !smtp;
  // Нет связи, выключен, нет SMTP — причины важнее облака
  const cloud = down || noSmtp ? null : warning;
  const text = down
    ? down
    : noSmtp
      ? t("rules.via.noSmtp", { name })
      : cloud
        ? cloud.text
        : mode === "smtp"
          ? t("rules.via.smtp", { name, smtp })
          : mode === "axxonnet"
            ? t("rules.via.cloud", { name })
            : t("rules.via.plain", { name });
  return (
    <div className={`rl-f sub rl-via${down || noSmtp || cloud ? " bad" : ""}`}>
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
