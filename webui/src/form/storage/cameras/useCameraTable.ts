import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { editUnit, openDrafts, useDrafts } from "../../../core/draft/drafts";
import { isOf, isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { schedulesQuery } from "../../../core/schedules";
import { unitsByIds, unitsQuery } from "../../../core/units/lists";
import { useFirstUnits } from "../../useFirstUnits";
import { draftValues } from "../../useUnitSchema";
import { archiveSpec, takesNew } from "../archive";
import { alarmAfter, ALARM } from "../alarmArchive";
import { lineOf, type CameraLine, type Recorder } from "../archiveCameras";
import {
  changeRow,
  isRecordMode,
  modeChoices,
  toProps,
  type Change,
  type Context,
  type RecordMode,
  type Row,
  withRule,
} from "../recording";
import { addHome, dropHome, moveHome, shownRows } from "../serverCameras";
import { useEdgeUnits } from "../useEdgeDevices";
import { str } from "../volume";
import { useStorages } from "../useVolumes";

const MAIN_STREAM = "main";
const NONE: Unit[] = [];
const serverOf = ({ properties, status }: Unit) => str(properties["serverId"] ?? status?.observed?.["serverId"]);

/** Камеры хранилища или сервера и запись каждой. Правки ложатся в план камеры. */
export function useCameraTable(place: Unit, targets: readonly string[], q: string) {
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
    modes: (id) => withRule(specOf(id).recordModes.filter(isRecordMode)),
  });
  /** Годится ли хранилище для записи камеры; резерв — только вместе с другим хранилищем */
  const takes = (id: string, main: boolean) =>
    specOf(id).recordModes.some((m) => isRecordMode(m) && !(main && m === "backup"));
  const save = ({ unit, props, rows: before }: CameraLine, rows: Row[]) => {
    const values = toProps(rows, unit);
    const scheduled = rows.some((r) => !r.readOnly && r.recordMode === "sched");
    values["recordScheduleId"] = scheduled
      ? (props["recordScheduleId"] ?? unit.properties["recordScheduleId"] ?? own[0]?.id)
      : undefined;
    for (const [name, value] of Object.entries(values)) editUnit(unit, ["properties", name], value);
    // Архив убрали из строк — выбор «Архив тревог» на нём снимается в том же черновике
    const alarm = alarmAfter(unit, props, before, rows);
    if (alarm) editUnit(unit, ["properties", ALARM], alarm.value);
    if (serverId !== null && !serverOf(unit) && rows.length > 0 && isWritable(unit, "serverId"))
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
    canEdit: (line: CameraLine) => can("patchUnit") && isWritable(line.unit, "recordMode"),
    /** Хранилища, которые можно выбрать для записи камеры: своего сервера и сетевые, кроме занятых. row = null — новая */
    homesFor: (line: CameraLine, row: Row | null): Unit[] => {
      const server = serverOf(line.unit) || serverId;
      const main = row ? row.main : !line.rows.some((r) => r.main);
      const taken = shownRows(line.rows).flatMap((r) => (r.archiveId === row?.archiveId ? [] : r.archiveId));
      const fits = (a: Unit) => takesNew(a) && takes(a.uid, main) && !taken.includes(a.uid);
      return [
        ...archives.filter((a) => server !== null && a.parentId === server),
        ...archives.filter((a) => a.parentId === null),
      ].filter(fits);
    },
    rowModes: (line: CameraLine, row: Row): RecordMode[] => modeChoices(row, contextOf(line)),
    add: (line: CameraLine, to: string) => save(line, addHome(line, to, contextOf(line))),
    drop: (line: CameraLine, id: string) => save(line, dropHome(line, id, contextOf(line))),
    move: (line: CameraLine, from: string, to: string) => save(line, moveHome(line, from, to, contextOf(line))),
    change: (line: CameraLine, change: Change) =>
      save(line, changeRow(line.rows, line.archiveId, change, contextOf(line))),
    setModes: (line: CameraLine, rows: readonly Row[], recordMode: RecordMode) =>
      save(
        line,
        rows.reduce((all, r) => changeRow(all, r.archiveId, { recordMode }, contextOf(line)), line.rows),
      ),
    setSchedule: ({ unit }: CameraLine, id: string) => editUnit(unit, ["properties", "recordScheduleId"], id),
  };
}
export type CameraTable = ReturnType<typeof useCameraTable>;
