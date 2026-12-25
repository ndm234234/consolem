import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown, valueAt } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { canEditField } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { EditSection } from "../../../form/EditSections";
import { FieldList } from "../../../form/FieldList";
import type { FieldSchema } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { PtzDeviceFields } from "./PtzDeviceFields";
import { asPort, portKey, usePorts } from "./usePorts";

const prop = (...path: string[]) => ["properties", ...path];
const PATHS = [prop("ptzEnabled"), prop("ptzSource"), prop("ptzPort"), prop("ptzProtocol"), prop("ptzAddress")];

/** Раздел «Поворотное устройство»; null — сервер его не знает. */
export function usePtzDevice(unit: Unit, schema: FieldSchema): EditSection | null {
  const t = useT();
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const get = (...path: string[]) => shown(unit, draft, prop(...path));
  const text = (...path: string[]) => {
    const v = get(...path);
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  };
  const port = asPort(get("ptzPort"));
  const portText = usePorts(schema, port).find((p) => p.key === portKey(port))?.label;
  if (!schema.properties?.["ptzEnabled"]) return null;
  const on = get("ptzEnabled") !== false;
  const byPort = get("ptzSource") === "port";
  const known = unit.properties["ptz"] === true || (byPort && port !== null);
  const canConnect = ["ptzSource", ...(on ? [] : ["ptzEnabled"])].every((name) => canEditField(system, unit, name));
  const status = t(on ? "cam.ptz.on" : "cam.ptz.off");
  const telemetry = byPort
    ? t("cam.ptz.portText", {
        port: portText ?? "—",
        protocol: text("ptzProtocol") || "—",
        address: text("ptzAddress") || "1",
      })
    : t("cam.ptz.self");
  const changed = ([, ...path]: string[]) => !same(get(...path), valueAt(unit, prop(...path)));
  return {
    id: "ptzdev",
    title: t("cam.ptz.device"),
    sum: known ? status : undefined,
    edits: PATHS,
    body: (editing) => {
      // Ещё не подключали: поля откроет кнопка, её правка идёт сразу в план
      if (editing && (known || PATHS.some(changed))) return <PtzDeviceFields unit={unit} schema={schema} />;
      if (!known)
        return (
          <div className="ptz-empty">
            <p>{t("cam.ptz.none")}</p>
            <p className="sub">{t("cam.ptz.noneHint")}</p>
            <Button
              small
              disabled={!editing || !canConnect}
              onClick={() => {
                editUnit(unit, prop("ptzSource"), "port");
                if (!on) editUnit(unit, prop("ptzEnabled"), true);
              }}
            >
              <Icon name="plus" />
              {t("cam.ptz.connect")}
            </Button>
          </div>
        );
      return (
        <>
          <div className="cs-state">
            {t("sections.now")} <b>{status}</b>
            {changed(prop("ptzEnabled")) && <span className="cs-chg">{t("sections.changed")}</span>}
          </div>
          <FieldList
            rows={[
              { id: "source", label: t("cam.ptz.telemetry"), value: telemetry, changed: PATHS.slice(1).some(changed) },
            ]}
          />
        </>
      );
    },
  };
}
