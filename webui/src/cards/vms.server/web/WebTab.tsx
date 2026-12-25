import type { Unit } from "../../../core/api/gen/contract.schemas";
import { editUnit } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { CopyChip } from "../../../ui/CopyChip";
import { useLocked } from "../Prop";
import { textOf } from "../textOf";
import { Certificate } from "./Certificate";
import { OnvifCard } from "./OnvifCard";
import { useWebText } from "./useWebText";
import { reservedOf, urls } from "./web";
import { WebCard, WebField } from "./WebField";

/** Вкладка «Веб, RTSP, ONVIF». */
export function WebTab({ unit }: { unit: Unit }) {
  return (
    <div className="web-tab">
      <WebServer unit={unit} />
      <Certificate unit={unit} />
      <Browser unit={unit} />
      <Rtsp unit={unit} />
      <OnvifCard unit={unit} />
    </div>
  );
}

function Check({ unit, name, off = false }: { unit: Unit; name: "enabled" | "recompress" | "cors"; off?: boolean }) {
  const t = useT();
  const { web } = useWebText(unit);
  const locked = useLocked(unit, "webServer");
  return (
    <label className="web-cb">
      <input
        type="checkbox"
        checked={web[name]}
        disabled={off || locked}
        onChange={(e) => editUnit(unit, ["properties", "webServer", name], e.target.checked)}
      />
      <span>
        {t(`web.${name}`)}
        <small>{t(`web.${name}Hint`)}</small>
      </span>
    </label>
  );
}

function WebServer({ unit }: { unit: Unit }) {
  const t = useT();
  const { web, https, badge } = useWebText(unit);
  const reserved = reservedOf(unit);
  const off = !web.enabled;
  const addresses = urls(web, textOf(unit.properties["ip"]), https);
  return (
    <WebCard title={t("web.server")} badge={badge} off={off}>
      <Check unit={unit} name="enabled" />
      <div className={off ? "web-body web-dim" : "web-body"}>
        <div className="web-row">
          <WebField unit={unit} name="httpPort" off={off} />
          <WebField unit={unit} name="httpsPort" off={off} />
          <WebField unit={unit} name="urlPrefix" off={off} />
        </div>
        <div className="web-addr">
          {addresses.length ? (
            <>
              <span className="web-addr-l">{t("web.address")}</span>
              {addresses.map((a) => (
                <CopyChip key={a} value={a} />
              ))}
            </>
          ) : (
            <span className="sub">{t("web.offHint")}</span>
          )}
        </div>
        {reserved && <p className="sub web-hint">{t("web.reserved", { from: reserved.from, to: reserved.to })}</p>}
      </div>
    </WebCard>
  );
}

function Browser({ unit }: { unit: Unit }) {
  const t = useT();
  const off = !useWebText(unit).web.enabled;
  return (
    <WebCard title={t("web.browser")}>
      <Check unit={unit} name="recompress" off={off} />
      <Check unit={unit} name="cors" off={off} />
    </WebCard>
  );
}

function Rtsp({ unit }: { unit: Unit }) {
  const t = useT();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const { rtspPort: port } = useWebText(unit).web;
  const host = (textOf(unit.properties["ip"]) || "localhost") + (port === undefined || port === 554 ? "" : `:${port}`);
  return (
    <WebCard title={t("web.rtsp")}>
      <div className="web-row">
        <WebField unit={unit} name="rtspPort" />
        <WebField unit={unit} name="rtspHttpPort" />
      </div>
      <p className="sub web-hint">{t("web.rtspHint")}</p>
      <div className="web-rtsp-ex">
        <span className="web-addr-l">{t("web.rtspAddress")}</span>
        <CopyChip value={t("web.rtspExample", { host })} />
        <span className="sub web-rtsp-n">{t("web.rtspNumber")}</span>
      </div>
      <p className="sub web-hint">{t("web.rtspName")}</p>
      <p className="sub web-hint">
        {t("web.rtspAdvice")}
        {can("listAccessKeys") && (
          <>
            {" "}
            {t("web.rtspKeys")}{" "}
            <button type="button" className="lk" onClick={() => go({ app: "acc", node: "keys" }, { link: true })}>
              {t("web.keys")}
            </button>
          </>
        )}
      </p>
    </WebCard>
  );
}
