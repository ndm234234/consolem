import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { inFolders } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Field } from "../../form/Field";
import type { FieldSchema } from "../../form/schema";
import { FolderField } from "../../form/storage/FolderField";
import { ReadOnly, UnitCard, UnitFields } from "../../form/UnitCard";
import { FoldersSection } from "../../tree/FoldersSection";
import { Card } from "../../ui/Card";
import { protocolEdits } from "./protocol";
import { usePos } from "./usePos";

const DRIVER = "PosXml";
const LEGACY = "POSLegacy";
const PARSER = { label: "pos.parserFiles", extensions: [".txt", ".prl"] } as const;

export function ConnTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const system = useSystem();
  const { value, set } = usePos(unit, schema);
  const driver = value("vendor") ?? DRIVER;
  const protocol = value("protocol");
  const legacy = driver === LEGACY;
  const setProtocol = (next: unknown) => {
    set("protocol", next);
    const now = { comPort: value("comPort"), baudRate: value("baudRate") };
    const edits = protocolEdits(String(next), now, schema.properties?.["baudRate"]?.default);
    for (const [name, v] of Object.entries(edits)) set(name, v);
  };
  const network = protocol === "rs232" ? [] : ["ip", "port"];
  const byProtocol = { rs232: ["comPort", "baudRate", "parity"], udp: ["udpMaxPacket"] }[String(protocol)] ?? [];
  const { mac } = unit.properties;
  const [serverId, parserFile] = [value("serverId"), value("parserFile")];
  // Драйвер — из перечня, в его порядке, как в старой; свой, которого в нём нет, остаётся первым
  const vendor = schema.properties?.["vendor"];
  const drivers = [...new Set([...(vendor?.examples ?? []).map(String), DRIVER])];
  if (typeof driver === "string" && !drivers.includes(driver)) drivers.unshift(driver);
  const driverField: FieldSchema = {
    ...vendor,
    enum: drivers,
    "x-enum-labels": Object.fromEntries(
      drivers.map((d) => [d, { text: d === DRIVER ? t("pos.recommended", { name: d }) : d }]),
    ),
    default: DRIVER,
  };
  // Касса работает на сервере своего домена
  const ownServer = schema.properties?.["serverId"];
  const serverField: FieldSchema = { ...ownServer, "x-ref": { ...ownServer?.["x-ref"], scope: "domain" } };
  const common = {
    unit,
    schema: { ...schema, properties: { ...schema.properties, vendor: driverField, serverId: serverField } },
  };
  return (
    <>
      <UnitCard
        {...common}
        title={t("pos.tab.gen")}
        fields={["name", "vendor", "model", ...network, "serverId"]}
        labels={{ vendor: t("pos.driver"), ip: t("pos.address") }}
        more={<ReadOnly label="MAC" value={typeof mac === "string" && mac ? mac : "—"} />}
        grid="g pos-g"
      >
        <p className="sub">{t("pos.about")}</p>
        {driver !== DRIVER && <div className="nt">{t("pos.notPosXml")}</div>}
      </UnitCard>
      <Card title={t("pos.receive")}>
        <UnitFields
          {...common}
          fields={[...byProtocol, "encoding"]}
          grid="g pos-g"
          top={0}
          lead={
            <Field
              name="protocol"
              schema={schema.properties?.["protocol"] ?? {}}
              value={protocol}
              readOnly={!system.can("patchUnit")}
              onChange={setProtocol}
            />
          }
        />
        <details className="pos-adv">
          <summary>{t("pos.more")}</summary>
          <UnitFields
            {...common}
            fields={[
              ...(legacy ? ["terminalType"] : []),
              "parserFile",
              "processing",
              "timeoutMs",
              "timeOffsetMs",
              ...(legacy ? ["retalix"] : []),
            ]}
            grid="g pos-g"
            top={8}
            own={{
              parserFile: (
                <FolderField
                  mode="file"
                  type={PARSER}
                  label="pos.f.parserFile"
                  placeholder="pos_kassa.prl"
                  disabled={!system.can("patchUnit")}
                  source={{ serverId: typeof serverId === "string" ? serverId : null }}
                  value={typeof parserFile === "string" ? parserFile : ""}
                  onChange={(path) => set("parserFile", path)}
                />
              ),
            }}
          />
          <p className="sub">{t("pos.parser")}</p>
        </details>
      </Card>
      {inFolders(system, unit.kind) && (
        <Card title={t("cam.folders")}>
          <FoldersSection unit={unit} />
        </Card>
      )}
    </>
  );
}
