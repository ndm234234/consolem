import { useId } from "react";
import type { LicenseKey, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { cardOf } from "./model";
import { productOf, type Words } from "./useWords";
import { PickFile, Offline } from "./KeyFiles";
import type { Source } from "./source";

export interface Props {
  licenseKey: LicenseKey | null;
  isNew: boolean;
  domains: readonly Unit[];
  words: Words;
  busy: boolean;
  /** Почему ключ не активирован */
  error: string;
  source: Source;
  /** Серийный номер вводили, а черновик его не хранит */
  lost: boolean;
  onChange: (values: Partial<Source>) => void;
}
export function StepKey({ licenseKey, isNew, domains, words, busy, error, source, lost, onChange }: Props) {
  const t = useT();
  const { can } = useSystem();
  const id = useId();
  if (licenseKey) {
    const { features } = cardOf(licenseKey, domains);
    return (
      <>
        {isNew && (
          <div className="nt ok" role="status">
            {t("lic.wz.activated")}
          </div>
        )}
        <dl className="wz-kv">
          <dt>{t("lic.wz.step.key")}</dt>
          <dd>
            {t("opt.lic.key", { x: licenseKey.serial })}{" "}
            {licenseKey.edition === "free" && <span className="lic-st lic-st-mu lic-ed">{t("lic.free")}</span>}
          </dd>
          <dt>{t("lic.product")}</dt>
          <dd>{productOf(licenseKey)}</dd>
          <dt>{t("lic.expires")}</dt>
          <dd>{words.expires(licenseKey)}</dd>
          <dt>{t("opt.page.lic")}</dt>
          <dd>{features.map((f) => `${words.feature(f)} ${words.total(f)}`).join(", ") || "—"}</dd>
        </dl>
      </>
    );
  }
  const upload = can("uploadFile");
  const ways: Source["way"][] = [
    ...(upload ? (["file"] as const) : []),
    "serial",
    "free",
    ...(upload && can("requestLicenseActivation") ? (["offline"] as const) : []),
  ];
  return (
    <>
      <div className="rl-opts">
        {ways.map((way) => (
          <label key={way} className={source.way === way ? "rl-opt on" : "rl-opt"}>
            <input
              type="radio"
              name="license-source"
              checked={source.way === way}
              disabled={busy}
              onChange={() => {
                onChange({ way, file: null, request: null });
              }}
            />
            <span>
              <b>{t(`lic.wz.way.${way}`)}</b>
              <small>{t(`lic.wz.way.${way}.hint`)}</small>
            </span>
          </label>
        ))}
      </div>
      {source.way === "file" && (
        <PickFile label={t("lic.wz.pickFile")} source={source} busy={busy} onChange={onChange} />
      )}
      {source.way === "serial" && (
        <>
          <label className="lw-lab" htmlFor={id}>
            {t("lic.serial")}
          </label>
          <input
            id={id}
            className="lw-serial"
            autoComplete="off"
            spellCheck={false}
            value={source.serial}
            onChange={(e) => {
              onChange({ serial: e.target.value });
            }}
          />
          <p className="sub">{t(lost && !source.serial.trim() ? "lic.wz.serialAgain" : "lic.wz.serialHint")}</p>
        </>
      )}
      {source.way === "free" && <p className="sub">{t("lic.wz.freeHint")}</p>}
      {source.way === "offline" && <Offline source={source} busy={busy} domains={domains} onChange={onChange} />}
      {error && (
        <p className="lw-err" role="alert">
          {error}
        </p>
      )}
      <p className="sub">{t("lic.wz.keyHint")}</p>
    </>
  );
}
