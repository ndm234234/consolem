import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import { shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { cloudName } from "../../../form/cloud/model";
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
      ? t("rules.via.down", { name: host.name, why: "offline" })
      : via.status?.link === "offline"
        ? t("rules.via.down", { name, why: "offline" })
        : value("enabled") === false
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
            ? product
              ? t("cloud.mail.via", { via: name, cloud: product })
              : t("rules.via.cloud", { name })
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
