import { useState, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isFoldered } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { EditSections, type EditSection } from "../../form/EditSections";
import { isOn } from "../../form/enabled";
import { EnabledLine } from "../../form/EnabledLine";
import { FieldsBody, pathsOf, pick } from "../../form/FieldList";
import { GeoFields } from "../../form/map/GeoFields";
import type { Entry } from "../../form/schema";
import { useSchemaSections } from "../../form/schemaSections";
import { useDrafts } from "../../core/draft/drafts";
import { foldersOf } from "../../tree/movedUnits";
import { FoldersSection } from "../../tree/FoldersSection";
import type { FolderName } from "../../tree/useAllFolders";
import { Connection } from "./Connection";
import { FolderAsk } from "./FolderAsk";
import { ModeLine } from "./ModeLine";
import type { Parts, TabProps } from "./parts";
import { useIoUnits } from "./useIoUnits";
import { useStorageSize } from "./useStorageSize";

const isNumber = (v: unknown): v is string => typeof v === "string" && /^\d+$/.test(v);

/** «Подключение». */
export function GenTab({ unit, schema, parts }: TabProps) {
  const t = useT();
  const system = useSystem();
  const params = (n: number) => t("sections.params", { n });
  // Регистратор собран из устройства: своей записи у него нет
  const { short } = unit.properties;
  const derived = unit.status?.observed?.["derived"] === true;
  const ident = pick(schema, ["name", "short", "identifier", "subtype"]).map(([name, p]): Entry => [
    name,
    // Номер не задан — номером служит числовое короткое имя
    name === "name" ? p : { ...p, readOnly: true, ...(name === "identifier" && isNumber(short) && { default: short }) },
  ]);
  // Адрес и порт — одна строка
  const conn = pick(schema, ["vendor", "model", "ip", "login", "password", "mac"]);
  const hasModelName = unit.properties["modelDisplayName"] !== undefined;
  const geo = pick(schema, ["lat", "lon", "azimuth"]);
  // «Включён» — в «Идентификации», порт и название модели — в «Подключении», режим настроек — строкой над карточкой
  const skip = [
    ...[...ident, ...conn, ...geo].map(([name]) => name),
    "enabled",
    "port",
    "modelDisplayName",
    "streamsMode",
  ];
  const driver = useSchemaSections(unit, schema, "tab.ipsrv.gen", { rest: true, skip });
  const { cameras, channels } = parts;
  const sum = [
    cameras.length > 0 && t("ips.sum.cameras", { n: cameras.length }),
    channels.length > 0 && t("ips.sum.channels", { n: channels.length }),
  ];
  const items: EditSection[] = [
    {
      id: "ident",
      title: t("cam.ident"),
      sum: params(ident.length),
      edits: derived ? [] : [["name"]],
      body: (editing) => (
        <>
          <EnabledLine unit={unit} />
          {derived && <p className="sub">{t("ips.derived")}</p>}
          <div style={{ marginBlockStart: 10 }}>
            <FieldsBody
              unit={unit}
              schema={schema}
              fields={ident}
              editing={editing}
              labels={{ identifier: "ID", subtype: t("ips.subtype") }}
              plain
            />
          </div>
        </>
      ),
    },
    {
      id: "conn",
      title: t("cam.conn"),
      sum: params(conn.length + (hasModelName ? 1 : 0)),
      edits: derived ? [] : pathsOf(pick(schema, ["login", "password"])),
      body: (editing) => <Connection unit={unit} schema={schema} editing={editing} />,
    },
  ];
  if (geo.length)
    items.push({
      id: "geo",
      title: t("cam.geo"),
      sum: params(geo.length),
      edits: pathsOf(geo),
      body: (editing) => <GeoFields unit={unit} schema={schema} fields={geo} editing={editing} />,
    });
  items.push(...driver, {
    id: "comp",
    title: t("ips.parts"),
    sum: sum.filter(Boolean).join(", "),
    body: <PartTiles unit={unit} parts={parts} />,
  });
  if (!derived && isFoldered(system, unit))
    items.push({
      id: "folders",
      title: t("cam.folders"),
      body: cameras.length ? <RecorderFolders unit={unit} cameras={cameras} /> : <FoldersSection unit={unit} />,
    });
  return (
    <>
      <ModeLine unit={unit} cameras={cameras} />
      <EditSections unit={unit} page="ipsrv.gen" items={items} />
    </>
  );
}

interface CamerasProps {
  unit: Unit;
  cameras: readonly Unit[];
}
/** Папки регистратора с камерами: консоль спросит, какие камеры стоят там же. */
function RecorderFolders({ unit, cameras }: CamerasProps) {
  const [folder, setFolder] = useState<FolderName | null>(null);
  const drafts = useDrafts((s) => s.drafts);
  // В папку регистратора ещё можно положить его камеры
  const offersAgain = (uid: string) => cameras.some((c) => !foldersOf(c, drafts[c.uid]).includes(uid));
  return (
    <>
      <FoldersSection
        unit={unit}
        note={<CameraFolders unit={unit} cameras={cameras} />}
        onAdd={setFolder}
        offersAgain={offersAgain}
      />
      {folder && <FolderAsk unit={unit} cameras={cameras} folder={folder} onClose={() => setFolder(null)} />}
    </>
  );
}

/** Камеры не берут папку регистратора. */
function CameraFolders({ unit, cameras }: CamerasProps) {
  const t = useT();
  const go = useNav((s) => s.go);
  const drafts = useDrafts((s) => s.drafts);
  const none = cameras.filter((c) => !foldersOf(c, drafts[c.uid]).length).length;
  return (
    <p className="sub">
      {t("ips.folders.note")} {none > 0 && t("ips.folders.none", { n: none, total: cameras.length })}{" "}
      <button type="button" className="lk" onClick={() => go({ app: "hw", node: unit.uid, tab: "chan" })}>
        {t("ips.folders.go")}
      </button>
    </p>
  );
}

/** Сколько у устройства каналов какого вида. */
function PartTiles({ unit, parts }: { unit: Unit; parts: Parts }) {
  const t = useT();
  const drafts = useDrafts((s) => s.drafts);
  const { inputs, outputs } = useIoUnits(parts);
  const { cameras, channels, audio, storage } = parts;
  const on = cameras.filter((c) => isOn(c, drafts[c.uid])).length;
  const size = useStorageSize(storage);
  const tiles = [
    cameras.length > 0 && (
      <Tile key="cams" unit={unit} tab="chan" label={t("ips.part.cameras")}>
        {on === cameras.length ? on : t("ips.part.of", { n: on, total: cameras.length })}
      </Tile>
    ),
    channels.length > 0 && (
      <Tile key="chan" unit={unit} tab="chan" label={t("ips.io")}>
        {channels.length}
      </Tile>
    ),
    inputs.length + outputs.length > 0 && (
      <Tile key="io" unit={unit} tab="chan" label={t("ips.part.io")}>
        {`${inputs.length} · ${outputs.length}`}
      </Tile>
    ),
    audio.length > 0 && (
      <Tile key="audio" unit={unit} tab="chan" label={t("ips.part.audio")}>
        {audio.length}
      </Tile>
    ),
    storage && (
      <Tile key="edge" unit={unit} tab="rec" label={t("ips.edge")}>
        {size || t("ips.part.has")}
      </Tile>
    ),
  ].filter(Boolean);
  return (
    <>
      {tiles.length ? <div className="mx">{tiles}</div> : <p className="sub">{t("ips.noParts")}</p>}
      <p className="sub" style={{ marginBlockStart: 8 }}>
        {t("ips.partsNote")}
      </p>
    </>
  );
}

function Tile({ unit, tab, label, children }: { unit: Unit; tab: string; label: string; children: ReactNode }) {
  const go = useNav((s) => s.go);
  return (
    <button type="button" className="mc" onClick={() => go({ app: "hw", node: unit.uid, tab })}>
      <span>{label}</span>
      <b>{children}</b>
    </button>
  );
}
