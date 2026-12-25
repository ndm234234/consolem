import { useId } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { canEditField } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Switch } from "../../../form/Field";
import type { FieldSchema } from "../../../form/schema";
import { NumberDone } from "../../../ui/NumberDone";
import { asPort, portKey, portOf, usePorts } from "./usePorts";

/** Поля раздела «Поворотное устройство». */
export function PtzDeviceFields({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const shut = (name: string) => !canEditField(system, unit, name);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const get = (name: string) => shown(unit, draft, ["properties", name]);
  const address = get("ptzAddress");
  const on = get("ptzEnabled") !== false;
  const byPort = get("ptzSource") === "port";
  const set = (name: string, value: unknown) => editUnit(unit, ["properties", name], value);
  // Поля на сервере нет: вернуться к умолчанию — снять правку, а не записать его
  const choose = (name: string, value: unknown, initial: unknown) =>
    set(name, unit.properties[name] === undefined && value === initial ? undefined : value);
  const text = (name: string) => {
    const v = get(name);
    return typeof v === "string" ? v : "";
  };
  const chosen = asPort(get("ptzPort"));
  const ports = usePorts(schema, chosen);
  const protocol = text("ptzProtocol");
  const known = (schema.properties?.["ptzProtocol"]?.examples ?? []).map(String);
  const protocols = protocol && !known.includes(protocol) ? [...known, protocol] : known;
  const setPort = (key: string) => {
    set("ptzPort", portOf(key) ?? (unit.properties["ptzPort"] === undefined ? undefined : null));
    // Умолчания у протокола нет, а без него устройство на линии не ответит
    if (key && !protocol && known[0] && !shut("ptzProtocol")) set("ptzProtocol", known[0]);
  };
  const sources = [
    ...(unit.properties["ptz"] === true ? [{ value: "self", label: t("cam.ptz.self"), on: !byPort }] : []),
    { value: "port", label: t("cam.ptz.byPort"), on: byPort },
  ];
  return (
    <>
      <div className="ptz-sw" data-field="ptzEnabled">
        <Switch on={on} labelId={id} disabled={shut("ptzEnabled")} onChange={() => choose("ptzEnabled", !on, true)} />
        <span id={id}>{t("cam.ptz.enable")}</span>
      </div>
      <div className="ptz-fld" data-field="ptzSource">
        <label id={`${id}t`}>{t("cam.ptz.telemetry")}</label>
        <div className="ptz-rbs" role="radiogroup" aria-labelledby={`${id}t`}>
          {sources.map((s) => (
            <label key={s.value} className="ptz-rb">
              <input
                type="radio"
                name={`${id}s`}
                checked={s.on}
                disabled={shut("ptzSource")}
                onChange={() => choose("ptzSource", s.value, "self")}
              />
              {s.label}
            </label>
          ))}
        </div>
      </div>
      {byPort && schema.properties?.["ptzPort"] && (
        <>
          <div className="g ptz-g">
            <div>
              <label htmlFor={`${id}p`}>{t("cam.ptz.port")}</label>
              <select
                id={`${id}p`}
                data-field="ptzPort"
                value={portKey(chosen)}
                disabled={shut("ptzPort")}
                onChange={(e) => setPort(e.target.value)}
              >
                <option value="">{t("cam.ptz.pickPort")}</option>
                {ports.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}r`}>{t("cam.ptz.protocol")}</label>
              <select
                id={`${id}r`}
                data-field="ptzProtocol"
                value={protocol}
                disabled={shut("ptzProtocol")}
                onChange={(e) => set("ptzProtocol", e.target.value)}
              >
                {!protocol && <option value="">{t("cam.ptz.pickProtocol")}</option>}
                {protocols.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}a`}>{t("cam.ptz.address")}</label>
              <NumberDone
                id={`${id}a`}
                data-field="ptzAddress"
                disabled={shut("ptzAddress")}
                min={0}
                max={255}
                value={typeof address === "number" ? address : 1}
                onDone={(typed) => {
                  const n = parseInt(typed, 10);
                  // Пустое поле — без правки: 0 тоже адрес
                  if (Number.isFinite(n)) choose("ptzAddress", Math.max(0, Math.min(255, n)), 1);
                }}
              />
            </div>
          </div>
          <small className="sub cs-hint">{t("cam.ptz.addressHint")}</small>
        </>
      )}
    </>
  );
}
