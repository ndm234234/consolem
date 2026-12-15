import { useId, useState } from "react";
import type { RuleStatus } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { serverParts } from "../serverParts";
import { useStatusText } from "../words";

const CODE = /^[a-z]+(\.[a-zA-Z]+)+$/;
/**
 * «Сервер: …» под режимом правила. «Не проверено» о многих устройствах — число, первые три имени и «Показать все»:
 * полный список раскрывается плавно, строки ниже съезжают (прототип 151).
 */
export function ServerLine({
  status,
  watched = 0,
  dirty = false,
}: {
  status: RuleStatus & { state: Exclude<RuleStatus["state"], "off"> };
  /** Устройств в событиях правила: «следит за событиями» называет их число */
  watched?: number;
  /** Есть неприменённая правка: слово сервера — о прежнем правиле */
  dirty?: boolean | undefined;
}) {
  const t = useT();
  const statusText = useStatusText();
  const id = useId();
  const [open, setOpen] = useState(false);
  const head = t(`rules.server.${status.state}`);
  const todo = status.state === "unchecked" ? ` ${t("rules.server.todo")}` : "";
  const parts = serverParts(status);
  if (status.state === "watching" && !status.reason && watched > 0)
    return <p className="sub">{t("rules.server.watchingN", { state: head, n: watched })}</p>;
  // Причина кодом — не слова для человека: саму ошибку называет красная полоса карточки, здесь — что из неё следует
  if (status.state === "refused" && CODE.test(status.reason))
    return <p className="sub">{t(dirty ? "rules.server.recheck" : "rules.server.refusedRule", { state: head })}</p>;
  if (!parts)
    return (
      <p className="sub">
        {t("rules.server", {
          state: head,
          has: status.reason || status.code ? "yes" : "no",
          reason: statusText(status),
        })}
        {todo}
      </p>
    );
  const short = t("rules.server.short", {
    off: parts.every((x) => /^«[^»]+»: нет связи/.test(x)) ? "yes" : "no",
    n: parts.length,
    names: parts
      .slice(0, 3)
      .map((x) => /^«[^»]+»/.exec(x)?.[0] ?? x)
      .join(", "),
    more: parts.length - 3,
  });
  return (
    <>
      <p className="sub">
        {t("rules.server", { state: head, has: "yes", reason: short })}
        {todo}{" "}
        <button
          type="button"
          className="lk lk-act"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {t(open ? "rules.server.fold" : "rules.server.all")}
        </button>
      </p>
      <div className={open ? "cs-sec" : "cs-sec closed"} id={id}>
        <div className="cs-body" inert={!open}>
          <div className="cs-bin">
            <div className="sub">
              {parts.map((x, i) => (
                <div key={i}>{x}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
