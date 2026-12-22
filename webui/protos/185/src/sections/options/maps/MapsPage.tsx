import { useRef } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKept } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { denialOf } from "../../../core/kinds/rights";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { isOffline, useShownDomains } from "../useSettings";
import { isEdited, useDrafts } from "./draft";
import type { ProviderId } from "./model";
import { ProviderForm } from "./ProviderForm";
import { ProviderList } from "./ProviderList";
import { useMaps, type Maps } from "./useMaps";
import "./maps.css";

/** Поставщики карт: у каждого домена свой список. */
export function MapsPage() {
  const domains = useShownDomains();
  const [chosen, setChosen] = useKept("maps.domain", "");
  const domain = domains.find((d) => d.uid === chosen) ?? domains.find((d) => !isOffline(d)) ?? domains[0];
  return domain ? <DomainMaps key={domain.uid} domain={domain} domains={domains} onDomain={setChosen} /> : null;
}

interface Props {
  domain: Unit;
  domains: readonly Unit[];
  onDomain: (uid: string) => void;
}
function DomainMaps({ domain, domains, onDomain }: Props) {
  const t = useT();
  const { can } = useSystem();
  const drafts = useDrafts();
  const maps = useMaps(domain);
  const [chosen, setChosen] = useKept<ProviderId | "">(`maps.provider.${domain.uid}`, "");
  const provider = maps.providers.find((p) => p.id === chosen) ?? maps.providers[0];
  const page = useRef<HTMLDivElement>(null);
  const select = (id: ProviderId) => {
    setChosen(id);
    // Форма другого поставщика — с начала, а не с места, где читали прежнюю
    if (page.current) page.current.scrollTop = 0;
  };
  const offline = isOffline(domain);
  const readOnly = offline || maps.busy || !can("patchUnit") || !!denialOf(domain, "edit");
  return (
    <>
      <div className="sc op-page mp-page" ref={page}>
        {domains.length > 1 && (
          <div className="xp-top">
            <label className="xp-dom">
              <span>{t("maps.domain")}</span>
              <select
                value={domain.uid}
                disabled={maps.busy}
                onChange={(e) => {
                  onDomain(e.target.value);
                }}
              >
                {domains.map((d) => (
                  <option key={d.uid} value={d.uid}>
                    {[d.name, isOffline(d) && t("tpl.offline"), isEdited(drafts[d.uid]) && t("tpl.edited")]
                      .filter(Boolean)
                      .join(" — ")}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className={offline ? "op-where op-where-off" : "op-where"}>
          <Icon name={offline ? "unplug" : "server"} />
          <span>{t(offline ? "opt.whereLost" : "maps.where", { x: domain.name })}</span>
        </div>
        <div className="mp-wrap">
          <ProviderList maps={maps} selected={provider?.id} readOnly={readOnly} onSelect={select} />
          {provider && (
            <div className="mp-form">
              <ProviderForm key={provider.id} maps={maps} provider={provider} readOnly={readOnly} />
            </div>
          )}
        </div>
      </div>
      {!offline && (maps.count > 0 || maps.refusal) && (
        <div className="main-actions bk-foot card-foot xp-foot">
          <Foot maps={maps} />
        </div>
      )}
    </>
  );
}

function Foot({ maps }: { maps: Maps }) {
  const t = useT();
  const { broken, refusal, count, busy } = maps;
  const names = (list: Maps["providers"]) => list.map(maps.nameOf).join(", ");
  const error = refusal?.text ?? (broken.length ? t("maps.broken", { list: names(broken) }) : null);
  return (
    <>
      {error === null ? (
        <span className="sub bk-foot-text">
          {t("tpl.pending", { n: count, list: names(maps.providers.filter((p) => maps.countOf(p) > 0)) })}
        </span>
      ) : (
        <span className="xp-ferr" role="alert">
          <Icon name="triangle-alert" size={14} /> {error}
        </span>
      )}
      <span className="tfoot-gap" />
      <Button small disabled={busy} onClick={maps.reset}>
        {t("common.reset")}
      </Button>
      <Button
        small
        primary
        busy={busy}
        disabled={!count || broken.length > 0}
        onClick={() => {
          maps.apply.mutate();
        }}
      >
        {t("tpl.apply")}
      </Button>
    </>
  );
}
