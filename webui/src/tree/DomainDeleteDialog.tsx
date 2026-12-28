import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { deleteUnit } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { ifMatch } from "../core/api/request";
import { scheduleDelete } from "../core/deletion/deletion";
import { chooseDomain, useDomains } from "../core/domain/domain";
import { dropDraft } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { nav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { Confirm } from "../ui/Confirm";
import { toast } from "../ui/toasts";
import { summaryOf, useDomainFacts } from "./domainFacts";

/** Удалить домен: его содержимое сервер переносит в другой. */
export function DomainDeleteDialog({ domain, onClose }: { domain: Unit; onClose: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const selectId = useId();
  const others = (useDomains().data ?? []).filter((d) => d.uid !== domain.uid);
  const [picked, setPicked] = useState<string | null>(null);
  const to = picked ?? others[0]?.uid;
  const { servers, unallocated, folders, storages } = useDomainFacts(domain.uid);
  const rows = [
    { what: "servers", n: servers?.length },
    { what: "unallocated", n: unallocated?.length },
    { what: "devices", n: summaryOf(domain)?.total },
    { what: "folders", n: folders?.length },
    { what: "storages", n: storages?.length },
  ] as const;
  const inside = rows.filter((r) => r.n);

  const commit = async () => {
    // Событие об удалении бывает раньше ответа, и выбор в рельсе уже снят (useDomainGone)
    const chosen = nav.getState().domain === domain.uid;
    try {
      // Пока шёл отсчёт, домен могли наполнить: место для содержимого называем всегда
      await deleteUnit(domain.uid, to === undefined ? undefined : { moveTo: to }, ifMatch(domain.version));
      dropDraft(domain.uid);
      if (chosen && [domain.uid, null].includes(nav.getState().domain)) chooseDomain(to ?? null);
      const { place, go } = nav.getState();
      if (place.node?.endsWith(domain.uid)) go(nodePlace(place, to));
      toast(t("domain.deleted"));
    } catch (e) {
      toast(problemText(e));
    }
    for (const key of ["tree", "unit", "units"]) void client.invalidateQueries({ queryKey: [key] });
  };
  if (!others.length)
    return (
      <Confirm title={t("domain.deleteAsk")} action={t("common.close")} onConfirm={onClose} onClose={onClose}>
        {t("domain.last")}
      </Confirm>
    );
  return (
    <Confirm
      title={t("domain.deleteAsk")}
      action={t("delete.action")}
      danger
      count={1}
      onClose={onClose}
      onConfirm={() => scheduleDelete([domain.uid], t("domain.label", { name: domain.name }), () => void commit())}
    >
      <p>{t("domain.willDelete", { name: domain.name })}</p>
      {inside.length ? (
        <>
          <div className="dom-del-list">
            {inside.map(({ what, n }) => (
              <div key={what}>
                <span>{t(`domain.has.${what}`)}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          <p>{t("domain.moveHint")}</p>
          <div className="g">
            <div>
              <label htmlFor={selectId}>{t("domain.moveTo")}</label>
              <select id={selectId} value={to} onChange={(e) => setPicked(e.target.value)}>
                {others.map((d) => (
                  <option key={d.uid} value={d.uid}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="sub">{t("domain.moveNote")}</p>
        </>
      ) : (
        <p className="sub">{t("domain.empty")}</p>
      )}
      <p className="sub">{t("delete.note")}</p>
    </Confirm>
  );
}
