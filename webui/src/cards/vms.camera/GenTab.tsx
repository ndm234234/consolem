import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isFoldered } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { EditSections, type EditSection } from "../../form/EditSections";
import { FieldsBody, pathsOf, pick } from "../../form/FieldList";
import { GeoFields } from "../../form/map/GeoFields";
import { Placement } from "../../form/Placement";
import type { FieldSchema } from "../../form/schema";
import { useCameraSections } from "./useCameraSections";
import { identifierOf } from "../../tree/contents/columns";
import { FoldersSection } from "../../tree/FoldersSection";
import { useAllFolders } from "../../tree/useAllFolders";
import { ByRecorder, ConnectionForm, ConnectionView, useConnectionFields } from "./Connection";
import { MainSwitches, SWITCH_PATHS, useSound } from "./MainSwitches";
import { RulesCard } from "../../form/rules/RulesCard";
import { CameraAcs } from "./CameraAcs";
import { CameraTime } from "./CameraTime";
import { withAfter } from "./withAfter";
import { useSendMode } from "./sendMode";

/** Вкладка «Подключение». */
export function GenTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const system = useSystem();
  const params = (n: number) => t("sections.params", { n });
  const { recorder } = useSendMode(unit);
  const sound = useSound(unit);
  // Номер не задан — номером служит числовое короткое имя, а у камеры регистратора — его номер и канал
  const number = identifierOf(unit.properties, recorder?.properties ?? null);
  // Раздел ONVIF: в нём время камеры
  const onvif = schema.properties?.["natRemap"]?.["x-ui-group"];
  // У Interop своих часов у камеры нет: важны часы другого сервера
  const interop = schema.properties?.["liveFromLocalServer"]?.["x-ui-group"];
  const timeGroups = [onvif, interop].map((g) => g?.key ?? g?.text).filter(Boolean);
  const ident = pick(schema, ["name", "short", "identifier"]);
  const conn = useConnectionFields(unit, schema);
  const place = pick(schema, ["labels", "alarmKinds"]);
  const geo = pick(schema, ["lat", "lon", "azimuth"]);
  const driver = useCameraSections(unit, schema, "gen").map((s) =>
    timeGroups.includes(s.id) ? withAfter(s, <CameraTime unit={unit} />) : s,
  );
  const items: EditSection[] = [
    {
      id: "ident",
      title: t("cam.ident"),
      sum: params(ident.length),
      edits: [...SWITCH_PATHS, ...pathsOf(ident)],
      kids: sound.edits,
      body: (editing) => (
        <>
          <MainSwitches unit={unit} schema={schema} editing={editing} />
          <FieldsBody
            unit={unit}
            schema={schema}
            fields={ident.map(([name, p]) => [
              name,
              name === "identifier" ? { ...p, readOnly: true, ...(number && { default: number }) } : p,
            ])}
            editing={editing}
            labels={{ identifier: "ID" }}
            plain
            top={10}
          />
        </>
      ),
    },
    recorder && !unit.properties["ip"]
      ? {
          id: "conn",
          title: t("cam.conn.viaRecorder"),
          sum: params(4),
          body: <ByRecorder unit={unit} recorder={recorder} />,
        }
      : {
          id: "conn",
          title: t("cam.conn"),
          sum: params(conn.filter(([name]) => name !== "port").length),
          edits: pathsOf(conn),
          body: (editing) =>
            editing ? (
              <ConnectionForm unit={unit} schema={schema} fields={conn} />
            ) : (
              <ConnectionView unit={unit} fields={conn} />
            ),
        },
  ];
  if (isFoldered(system, unit))
    items.push({
      id: "folders",
      title: t("cam.folders"),
      body: <FoldersSection unit={unit} note={recorder && <RecorderFolders recorder={recorder} />} />,
    });
  if (place.length)
    items.push({
      id: "place",
      title: t("cam.place"),
      sum: params(place.length),
      edits: pathsOf(place),
      body: (editing) => <Placement unit={unit} schema={schema} editing={editing} />,
    });
  if (geo.length)
    items.push({
      id: "geo",
      title: t("cam.geo"),
      sum: params(geo.length),
      edits: pathsOf(geo),
      body: (editing) => <GeoFields unit={unit} schema={schema} fields={geo} editing={editing} />,
    });
  // Виды СКУД есть не у каждой системы
  if (system.kinds.has("acfa"))
    items.push({ id: "acs", title: t("acs.cam.acsTitle"), body: <CameraAcs unit={unit} /> });
  return (
    <>
      <EditSections unit={unit} page="camera.gen" items={[...items, ...driver]} />
      {/* Правила — на первой вкладке: «Просмотра» в системе нет */}
      {!system.can("startUnitLive") && <RulesCard unit={unit} />}
    </>
  );
}

function RecorderFolders({ recorder }: { recorder: Unit }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { all = [] } = useAllFolders();
  const names = all.filter((f) => recorder.folders?.includes(f.uid)).map((f) => f.name);
  return (
    <p className="sub">
      {t("cam.folders.recorder")}{" "}
      <button
        type="button"
        className="lk"
        onClick={() => go({ app: "hw", node: recorder.uid, tab: "gen" }, { link: true })}
      >
        {recorder.name}
      </button>
      {names.length > 0 && ` (${names.join(", ")})`}. {t("cam.folders.own")}
    </p>
  );
}
