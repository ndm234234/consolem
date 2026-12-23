import { useRef, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKept } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { isOffline, useShownDomains } from "../useSettings";
import { useDrafts } from "./draft";
import { type BoxId, type Change } from "./model";
import { Position } from "./Position";
import { Sheet } from "./Sheet";
import { TemplateForm } from "./TemplateForm";
import { useTemplate, type Editing } from "./useTemplate";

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
  const { can } = useSystem();
  const drafts = useDrafts();
  const editing = useTemplate(domain);
  const [selected, setSelected] = useState<BoxId>("frame");
  const [zoom, setZoom] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const offline = isOffline(domain);
  const text = useText();
  const orientation =
    text(editing.schema?.properties?.orientation?.["x-enum-labels"]?.[editing.now.orientation]) ||
    editing.now.orientation;
  const readOnly = offline || editing.apply.isPending || !can("patchUnit");
  const edited = (d: Unit) => {
    const draft = drafts[d.uid];
    return draft && Object.keys(draft.values).length + Object.keys(draft.files).length > 0;
  };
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
                disabled={editing.apply.isPending}
                onChange={(e) => {
                  onDomain(e.target.value);
                }}
              >
                {domains.map((d) => (
                  <option key={d.uid} value={d.uid}>
                    {[d.name, isOffline(d) && t("tpl.offline"), edited(d) && t("tpl.edited")]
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
      {!offline && (editing.changed.length > 0 || editing.error) && (
        <div className="main-actions bk-foot card-foot xp-foot">
          <Foot editing={editing} />
        </div>
      )}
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
            // Как в старой: есть правки — «Сбросить» и «Применить», нет — «Изменений нет.» и «Закрыть»
            !offline && (editing.changed.length > 0 || editing.error) ? (
              <Foot editing={editing} />
            ) : (
              <>
                <span className="sub">{t(offline ? "tpl.zoom.offline" : "tpl.zoom.none")}</span>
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
            )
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

const SHOWN = 3;

function Foot({ editing }: { editing: Editing }) {
  const t = useT();
  const { changed, apply, error } = editing;
  const label = (c: Change) => {
    if (c === "comment" || c === "frame" || c === "time") return t("tpl.placeOf", { x: t(`tpl.box.${c}`) });
    return t(`tpl.${c}`);
  };
  const list = changed.slice(0, SHOWN).map(label).join(", ") + (changed.length > SHOWN ? "…" : "");
  return (
    <>
      {error ? (
        <span className="xp-ferr" role="alert">
          <Icon name="triangle-alert" size={14} /> {error}
        </span>
      ) : (
        <span className="sub bk-foot-text">{t("tpl.pending", { n: changed.length, list })}</span>
      )}
      <span className="tfoot-gap" />
      <Button small disabled={apply.isPending} onClick={editing.reset}>
        {t("common.reset")}
      </Button>
      <Button
        small
        primary
        busy={apply.isPending}
        disabled={!changed.length}
        onClick={() => {
          apply.mutate();
        }}
      >
        {t("tpl.apply")}
      </Button>
    </>
  );
}
