import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { canDelete, inFolders, isDriverOwned } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Field } from "../../form/Field";
import type { FieldSchema } from "../../form/schema";
import { FolderField } from "../../form/storage/FolderField";
import { ReadOnly, UnitCard, UnitFields } from "../../form/UnitCard";
import { DeleteDialog } from "../../tree/DeleteDialog";
import { FoldersSection } from "../../tree/FoldersSection";
import { Card } from "../../ui/Card";
import { ParserState } from "./ParserState";
import { protocolEdits } from "./protocol";
import { usePos } from "./usePos";
import { useSerialPorts } from "./useSerialPorts";

const DRIVER = "PosXml";
const LEGACY = "POSLegacy";
const XML_TERMINAL = "XML PROTOCOL";
const XML = { label: "pos.parserFiles.xml", extensions: [".txt"] } as const;
const PRL = { label: "pos.parserFiles.pos", extensions: [".prl"] } as const;

export function ConnTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const system = useSystem();
  const pos = usePos(unit, schema);
  const { value, set } = pos;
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
  const server = typeof serverId === "string" && serverId ? serverId : null;
  const file = typeof parserFile === "string" ? parserFile : "";
  // Первым — тип выбранного файла, а без файла — тот, который читает драйвер
  const xmlFirst = file ? !/\.prl$/i.test(file) : !legacy || value("terminalType") === XML_TERMINAL;
  const { ports, failed } = useSerialPorts(server, protocol === "rs232");
  const port = ports?.find((p) => p.name === value("comPort"));
  const portHint = failed
    ? t("pos.port.failed")
    : ports &&
      (ports.length
        ? port
          ? port.description
          : t("pos.port.own", { ports: ports.map((p) => p.name).join(", ") })
        : t("pos.port.none"));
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
  const portField = schema.properties?.["comPort"];
  // У драйвера один тип терминала (PosXml) — выбор, а не ввод
  const terminal = schema.properties?.["terminalType"];
  const onlyType = terminal?.examples?.length === 1 ? String(terminal.examples[0]) : null;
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
        <Remove unit={unit} />
      </UnitCard>
      <Card title={t("pos.receive")}>
        <UnitFields
          {...common}
          fields={[...byProtocol, "encoding"]}
          own={{
            // Список портов; свой порт тоже можно ввести
            ...(portField && {
              comPort: (
                <div>
                  <Field
                    name="comPort"
                    schema={ports?.length ? { ...portField, examples: ports.map((p) => p.name) } : portField}
                    notes={Object.fromEntries((ports ?? []).map((p) => [p.name, p.description ?? ""]))}
                    value={value("comPort")}
                    readOnly={!system.can("patchUnit")}
                    changed={(value("comPort") ?? null) !== (unit.properties["comPort"] ?? null)}
                    onChange={(v) => set("comPort", v)}
                  />
                  {portHint && <p className="sub">{portHint}</p>}
                </div>
              ),
            }),
          }}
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
              "terminalType",
              "parserFile",
              "processing",
              "timeoutMs",
              "timeOffsetMs",
              ...(legacy ? ["retalix"] : []),
            ]}
            grid="g pos-g"
            top={8}
            own={{
              ...(onlyType && {
                terminalType: (
                  <Field
                    name="terminalType"
                    schema={{ ...terminal, enum: [onlyType] }}
                    value={value("terminalType")}
                    readOnly={!system.can("patchUnit")}
                    emptyLabel={t("pos.terminal.none")}
                    changed={(value("terminalType") ?? null) !== (unit.properties["terminalType"] ?? null)}
                    onChange={(v) => set("terminalType", v)}
                  />
                ),
              }),
              parserFile: (
                <div>
                  <FolderField
                    mode="file"
                    type={xmlFirst ? XML : PRL}
                    moreTypes={[xmlFirst ? PRL : XML]}
                    label="pos.f.parserFile"
                    placeholder={xmlFirst ? "pos_xml.txt" : "pos_kassa.prl"}
                    disabled={!system.can("patchUnit")}
                    source={{ serverId: server }}
                    value={file}
                    onChange={(path) => set("parserFile", path)}
                  />
                  <ParserState pos={pos} />
                </div>
              ),
            }}
          />
          <p className="sub">{t("pos.parser")}</p>
          <p className="sub">{t("pos.psim")}</p>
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

/** Удалить источник. Источник под IP-сервером ведёт драйвер: его только выключают. */
function Remove({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const [asking, setAsking] = useState(false);
  if (!canDelete(system, unit.kind)) return null;
  if (isDriverOwned(system, unit)) return <p className="sub">{t("pos.delete.driver")}</p>;
  return (
    <div className="kb-acts">
      <button type="button" className="lk lk-act kb-del" onClick={() => setAsking(true)}>
        {t("pos.delete")}
      </button>
      {asking && <DeleteDialog ids={[unit.uid]} onClose={() => setAsking(false)} />}
    </div>
  );
}
