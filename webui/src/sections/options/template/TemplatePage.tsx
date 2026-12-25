import { useRef, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKept } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { canEditField } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { useOptionEdits } from "../plan";
import { isOffline, useShownDomains } from "../useSettings";
import { type BoxId } from "./model";
import { Position } from "./Position";
import { Sheet } from "./Sheet";
import { TemplateForm } from "./TemplateForm";
import { useTemplate } from "./useTemplate";

/** Шаблон PDF: у каждого домена свой. */
export function TemplatePage() {
  const domains = useShownDomains();
  const [chosen, setChosen] = useKept("tpl.domain", "");
  const domain = domains.find((d) => d.uid === chosen) ?? domains.find((d) => !isOffline(d)) ?? domains[0];
  return domain ? <DomainTemplate key={domain.uid} domain={domain} domains={domains} onDomain={setChosen} /> : null;
}

interface Props {
  domain: Unit;
  domains: readonly Unit[];
  onDomain: (uid: string) => void;
}
function DomainTemplate({ domain, domains, onDomain }: Props) {
  const t = useT();
  const system = useSystem();
  const { edited } = useOptionEdits();
  const editing = useTemplate(domain);
  const [selected, setSelected] = useState<BoxId>("frame");
  const [zoom, setZoom] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const offline = isOffline(domain);
  const text = useText();
  const orientation =
    text(editing.schema?.properties?.orientation?.["x-enum-labels"]?.[editing.now.orientation]) ||
    editing.now.orientation;
  const readOnly = offline || !canEditField(system, domain, "export");
  const sheet = <Sheet editing={editing} selected={selected} onSelect={setSelected} readOnly={readOnly} />;
  const position = !readOnly && <Position editing={editing} selected={selected} onSelect={setSelected} />;
  const form = <TemplateForm domain={domain} editing={editing} readOnly={readOnly} />;
  return (
    <>
      <div className="sc op-page xp-page">
        {domains.length > 1 && (
          <div className="xp-top">
            <label className="xp-dom">
              <span>{t("tpl.domain")}</span>
              <select
                value={domain.uid}
                onChange={(e) => {
                  onDomain(e.target.value);
                }}
              >
                {domains.map((d) => (
                  <option key={d.uid} value={d.uid}>
                    {[d.name, isOffline(d) && t("tpl.offline"), edited("export", d.uid) && t("tpl.edited")]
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
          <span>{t(offline ? "opt.whereLost" : "tpl.where", { x: domain.name })}</span>
        </div>
        {editing.error !== null && (
          <p className="xp-ferr" role="alert">
            <Icon name="triangle-alert" size={14} /> {editing.error}
          </p>
        )}
        <div className="xp-wrap">
          <div className="xp-form">{form}</div>
          <div className="card xp-prev">
            <div className="ch">
              {t("tpl.preview")}
              <Button
                small
                className="xp-zoom-btn"
                onClick={() => {
                  setZoom(true);
                }}
              >
                <Icon name="maximize" size={14} />
                {t("tpl.zoom")}
              </Button>
            </div>
            <div className="cb">
              <div className="xp-stage">{sheet}</div>
              {position}
            </div>
          </div>
        </div>
      </div>
      {zoom && (
        <Dialog
          wide="full"
          focus={close}
          title={
            <>
              <b>{t("opt.page.export")}</b>{" "}
              <span className="sub">
                {domain.name} · {orientation}
              </span>
            </>
          }
          onClose={() => {
            setZoom(false);
          }}
          foot={
            <>
              <span className="sub">
                {offline
                  ? t("tpl.zoom.offline")
                  : editing.changed.length
                    ? t("tpl.zoom.pending", { n: editing.changed.length })
                    : t("tpl.zoom.none")}
              </span>
              <span className="tfoot-gap" />
              <Button
                small
                ref={close}
                onClick={() => {
                  setZoom(false);
                }}
              >
                {t("common.close")}
              </Button>
            </>
          }
        >
          <div className="xp-zb">
            <div className="xp-stage xp-zstage">{sheet}</div>
            <div className="xp-zside">
              {position && (
                <div className="card">
                  <div className="ch">{t("tpl.place")}</div>
                  <div className="cb">{position}</div>
                </div>
              )}
              {form}
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
