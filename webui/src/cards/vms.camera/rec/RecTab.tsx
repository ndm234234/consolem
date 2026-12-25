import { isOf } from "../../../core/kinds/abilities";
import { useChildList } from "../useChildren";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { EditSections, type EditSection } from "../../../form/EditSections";
import { isReadOnly, type FieldSchema } from "../../../form/schema";
import { useCameraSections } from "../useCameraSections";
import { plannedDetector } from "../../../form/storage/motionDetector";
import { EdgeStorage } from "../../../form/storage/EdgeStorage";
import { RECORD_PROPS } from "./recording";
import { RecordingRules } from "./RecordingRules";
import { RecordingTarget } from "./RecordingTarget";
import { NewScan, Scans } from "./Scans";
import { Storages } from "./Storages";
import { useRecording } from "./useRecording";
import { useRecordingRules } from "./useRecordingRules";
import { NewWatch, Watches } from "./Watches";

/** Параметры драйвера о карте памяти — в разделе «Встроенное хранилище» */
const EDGE_SWITCH = "cam.edge";

/** Вкладка «Архив». */
export function RecTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const siblings = useChildList(unit.parentId).filter((c) => isOf(system, c.kind, "vms.camera/1")).length;
  const recording = useRecording(unit, schema);
  const draft = useDrafts((d) => d.drafts[unit.uid]);
  const { detectors } = recording;
  // Детектор из плана движения уже считается
  const detects = detectors.length > 0 || plannedDetector(system, draft, detectors, "") !== null;
  const rules = useRecordingRules(unit, detects);
  const driver = useCameraSections(unit, schema, "rec");
  const { edge, rows } = recording;
  const serverField = schema.properties?.["serverId"];
  const jobs = unit.status?.observed?.["archiveJobs"] !== false;

  const items: EditSection[] = [];
  // Систему, которая сама размещает камеры, просят о сервере записи отдельно
  const pinned = serverField && !isReadOnly(serverField) && (unit.writable?.includes("serverId") ?? true);
  if (can("putUnitRecordingTarget") && !pinned)
    items.push({ id: "target", title: t("rec.target"), body: <RecordingTarget unit={unit} /> });
  items.push({
    id: "storages",
    title: t("rec.storages"),
    sum: String(rows.length),
    mark: <span className="sub">{rows.length}</span>,
    edits: RECORD_PROPS.map((name) => ["properties", name]),
    body: (editing) => <Storages recording={recording} rules={rules} editing={editing} />,
  });

  const own = driver.find((s) => s.title === t(EDGE_SWITCH));
  const details = edge && (
    <EdgeStorage
      camera={unit}
      edge={edge}
      onRecorder={edge.parentId !== unit.uid}
      cameras={edge.parentId === unit.uid ? 1 : siblings || undefined}
      rules={rules.filter((r) => r.action === "replicate").length}
    />
  );
  if (own)
    items.push({
      ...own,
      body: (editing, edit) => (
        <>
          {typeof own.body === "function" ? own.body(editing, edit) : own.body}
          {details && (
            <div className="cs-after">
              {edgeIsOff(recording.props, schema) ? <p className="sub">{t("rec.edge.off")}</p> : details}
            </div>
          )}
        </>
      ),
    });
  else if (details) items.push({ id: "edge", title: t(EDGE_SWITCH), body: details });
  items.push(...driver.filter((s) => s !== own));

  if (rules.length && rows.length)
    items.push({
      id: "rules",
      title: t("rec.rules"),
      sum: String(rules.length),
      mark: <span className="sub">{rules.length}</span>,
      body: <RecordingRules unit={unit} rules={rules} detects={detects} />,
    });
  if (!jobs) items.push({ id: "jobs", title: t("rec.jobs"), body: <p className="sub">{t("rec.jobs.off")}</p> });
  if (jobs && can("listArchiveWatches") && edge)
    items.push({
      id: "watches",
      title: t("rec.watches"),
      mark: can("createArchiveWatch") && <NewWatch recording={recording} />,
      body: <Watches recording={recording} />,
    });
  if (jobs && can("listArchiveScans") && rows.length)
    items.push({
      id: "scans",
      title: t("rec.scans"),
      mark: can("createArchiveScan") && <NewScan recording={recording} />,
      body: <Scans recording={recording} />,
    });
  return <EditSections unit={unit} page="camera.rec" items={items} />;
}

// Главный переключатель раздела карты памяти — единственный переключатель с этой вкладкой
function edgeIsOff(props: Unit["properties"], schema: FieldSchema): boolean {
  const name = Object.entries(schema.properties ?? {}).find(
    ([, p]) => p["x-ui-tab"]?.key === "tab.camera.rec" && p.type === "boolean",
  )?.[0];
  return name !== undefined && props[name] === false;
}
