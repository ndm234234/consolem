import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { editUnit, openDrafts, useDrafts } from "../../../core/draft/drafts";
import { isOf, isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { schedulesQuery } from "../../../core/schedules";
import { useT } from "../../../core/i18n/I18n";
import { unitsByIds, unitsQuery } from "../../../core/units/lists";
import { useFirstUnits } from "../../useFirstUnits";
import { draftValues } from "../../useUnitSchema";
import { archiveSpec } from "../archive";
import { alarmChoices, anyAlarmField, hasAlarmField, alarmAfter, ALARM } from "../alarmArchive";
import { isFailover } from "../failover";
import { bindingOf, lineOf, type CameraLine, type Recorder } from "../archiveCameras";
import {
  changeRow,
  dropRow,
  isRecordMode,
  setMode,
  toProps,
  type Change,
  type Context,
  type RecordMode,
  type Row,
} from "../recording";
import { useEdgeUnits } from "../useEdgeDevices";
import { str } from "../volume";
import { useStorages } from "../useVolumes";

const MAIN_STREAM = "main";
const NONE: Unit[] = [];
const serverOf = ({ properties, status }: Unit) => str(properties["serverId"] ?? status?.observed?.["serverId"]);

/** Камеры хранилища или сервера и запись каждой. Правки ложатся в план камеры. */
export function useCameraTable(place: Unit, targets: readonly string[], q: string) {
  const t = useT();
  const system = useSystem();
  const { can, limits } = system;
  const onServer = isOf(system, place.kind, "vms.server/1");
  const serverId = onServer ? place.uid : place.parentId;
  const domainId = place.domainId ?? null;
  // Хранилище сервера доступно камерам сервера, сетевое — всему домену
  const near = useFirstUnits(
    { implements: "vms.camera/1", ...(serverId !== null ? { serverId } : domainId !== null && { domainId }) },
    limits.pageMax,
    q,
  );
  const bound = useQuery({ ...unitsQuery({ implements: "vms.camera/1", archiveId: place.uid }), enabled: !onServer });
  // Камера ещё без сервера подходит любому хранилищу своего домена
  const idle = useFirstUnits(
    { implements: "vms.camera/1", noRecord: true, ...(domainId !== null && { domainId }) },
    limits.pageMax,
    q,
    serverId !== null && domainId !== null,
  ).list;
  const { archives } = useStorages(domainId);
  const edges = useEdgeUnits(domainId).data ?? NONE;
  const schedules = useQuery({ ...schedulesQuery, enabled: can("listSchedules"), staleTime: 60_000 });
  const state = useDrafts((s) => s);
  const { drafts } = state;
  const open = openDrafts(state);
  const servers =
    useQuery({
      ...unitsQuery({ implements: "vms.server/1", ...(domainId !== null && { domainId }) }),
      enabled: !onServer,
    }).data ?? NONE;

  const byId = new Map(archives.map((a) => [a.uid, a]));
  const specOf = (id: string) => archiveSpec(system, byId.get(id)?.kind ?? "");
  const withEdge = new Set(edges.map((e) => e.parentId));
  const homeless = (idle ?? NONE).filter((u) => !serverOf(u));
  const units = new Map([...(near.list ?? NONE), ...(bound.data ?? NONE), ...homeless].map((u) => [u.uid, u]));
  const parents = [...new Set([...units.values()].flatMap((u) => u.parentId ?? []))].toSorted();
  const hubs = useQuery({
    queryKey: ["units", "ids", parents],
    enabled: parents.length > 0,
    staleTime: 30_000,
    queryFn: () => unitsByIds(parents, limits.idsMax),
  }).data;
  const recorders = new Map<string, Recorder>(
    (hubs ?? NONE).map((u) => [u.uid, { uid: u.uid, name: u.name, ip: str(u.properties["ip"]) }]),
  );
  const own = schedules.data?.filter((s) => !s.owner) ?? [];
  const contextOf = ({ unit }: CameraLine): Context => ({
    hasEdge: withEdge.has(unit.uid) || withEdge.has(unit.parentId),
    mainStream: MAIN_STREAM,
    isSource: (id) => specOf(id).replicaSource,
    modes: (id) => specOf(id).recordModes.filter(isRecordMode),
  });
  const save = ({ unit, props, rows: before }: CameraLine, rows: Row[]) => {
    const values = toProps(rows, unit);
    const scheduled = rows.some((r) => !r.readOnly && r.recordMode === "sched");
    values["recordScheduleId"] = scheduled ? (props["recordScheduleId"] ?? own[0]?.id) : undefined;
    for (const [name, value] of Object.entries(values)) editUnit(unit, ["properties", name], value);
    // Архив убрали из строк — выбор «Архив тревог» на нём снимается в том же черновике
    const alarm = alarmAfter(unit, props, before, rows);
    if (alarm) editUnit(unit, ["properties", ALARM], alarm.value);
    if (serverId !== null && !serverOf(unit) && rows.some((r) => r.recordMode !== "none"))
      editUnit(unit, ["properties", "serverId"], serverId);
  };
  return {
    /** Страница таблицы: хранилище или сервер */
    page: place.uid,
    lines: [...units.values()].map((unit) => lineOf(unit, draftValues(unit, drafts[unit.uid]), targets)),
    ready: near.base !== undefined && (onServer || bound.data !== undefined),
    error: near.error ?? bound.error,
    /** Камер больше, чем прочитано */
    more: near.more,
    archive: (id: string) => byId.get(id),
    schedules: own,
    /** Регистратор камеры; нет — камера сама по себе */
    recorder: ({ unit }: CameraLine) => (unit.parentId === null ? undefined : recorders.get(unit.parentId)),
    canNewSchedule: can("createSchedule"),
    planned: (line: CameraLine) => open[line.unit.uid] !== undefined,
    /** Куда камера пишет с правками: «Не пишет сюда» — у той, что пишет в другое хранилище */
    bindingNow: ({ rows }: CameraLine) => bindingOf(rows, targets),
    /** Режимы, которые бывают у этой камеры в хранилище строки */
    modes: (line: CameraLine): RecordMode[] => contextOf(line).modes(line.archiveId),
    /** Почему сюда нельзя писать этой камере; null — можно */
    whyNot: (line: CameraLine): string | null => {
      if (line.row) return null;
      const target = byId.get(line.archiveId);
      if (!line.archiveId) return t("acam.noTargets");
      if (target && isFailover(target)) return t("arc.failover.noCameras");
      if (target?.properties["admits"] === false) return t("arc.closed");
      // В резерв камера пишет только вместе с основным хранилищем: его настраивают у неё
      const server = servers.find((s) => s.uid === serverOf(line.unit));
      const backup = target && specOf(target.uid).recordModes.every((m) => m === "backup");
      return backup && server ? t("acam.far", { name: server.name }) : null;
    },
    /** Столбец «Архив тревог»: только у сервера, и если вид камеры объявил поле */
    alarm: onServer && anyAlarmField(system),
    /** Архив тревог можно выбрать: камера пишет хоть куда-то, а поле объявлено и открыто */
    alarmOpen: ({ unit, rows }: CameraLine) =>
      hasAlarmField(system, unit.kind) && alarmChoices(rows).length > 0 && can("patchUnit") && isWritable(unit, ALARM),
    /** Архив тревог словами; null — камера не пишет никуда */
    alarmText: ({ rows, props, unit }: CameraLine): string | null => {
      if (!hasAlarmField(system, unit.kind) || !alarmChoices(rows).length) return null;
      const id = props[ALARM];
      return typeof id === "string" && id !== "" ? (byId.get(id)?.name ?? id) : "";
    },
    setAlarm: ({ unit }: CameraLine, archiveId: string | undefined) => editUnit(unit, ["properties", ALARM], archiveId),
    canEdit: (line: CameraLine) => can("patchUnit") && isWritable(line.unit, "recordMode"),
    setMode: (line: CameraLine, mode: RecordMode) => {
      const context = contextOf(line);
      // «Не пишет» у сервера — ни в одно из его хранилищ
      const drop = targets.reduce((rows, id) => dropRow(rows, id, context), line.rows);
      save(line, mode === "none" ? drop : setMode(line.rows, line.archiveId, mode, context));
    },
    change: (line: CameraLine, change: Change) =>
      save(line, changeRow(line.rows, line.archiveId, change, contextOf(line))),
    setSchedule: ({ unit }: CameraLine, id: string) => editUnit(unit, ["properties", "recordScheduleId"], id),
  };
}
export type CameraTable = ReturnType<typeof useCameraTable>;
