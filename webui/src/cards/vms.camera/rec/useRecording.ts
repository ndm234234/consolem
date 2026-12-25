import { useQuery } from "@tanstack/react-query";
import { listLicenses, listUnits } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { canEditField, isOf } from "../../../core/kinds/abilities";
import { schedulesQuery } from "../../../core/schedules";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNames } from "../../../form/RefField";
import { alarmAfter } from "../../../form/storage/alarmArchive";
import { takesNew } from "../../../form/storage/archive";
import type { FieldSchema } from "../../../form/schema";
import { draftValues } from "../../../form/useUnitSchema";
import { useChildList, useEdgeStorage, useStreams } from "../useChildren";
import {
  isRecordMode,
  RECORD_MODES,
  rowsOf,
  toProps,
  type Context,
  type RecordMode,
  type Row,
  withRule,
} from "./recording";

const MAIN_STREAM = "main";

/** Описание полей строки: у основной — свойства камеры, у других — строка extraArchives. undefined — схема молчит. */
const rowSchema = (schema: FieldSchema, main: boolean) =>
  main ? schema.properties : schema.properties?.["extraArchives"]?.items?.properties;

/** Запись камеры: строки хранилищ с черновиком и всё, из чего их выбирают. schema — схема этой камеры. */
export function useRecording(unit: Unit, schema: FieldSchema) {
  const system = useSystem();
  const { can, kinds, limits } = system;
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const props = draftValues(unit, draft);
  const rows = rowsOf(props, unit);
  const domainId = unit.domainId ?? null;
  const domain = domainId === null ? {} : { domainId };

  const children = useChildList(unit.uid);
  const edge = useEdgeStorage(unit);
  const streams = useStreams(children).map((s) => {
    const { streamId } = s.properties;
    return { id: typeof streamId === "string" ? streamId : s.uid, name: s.name };
  });
  const archives = useQuery({
    queryKey: ["archives", domainId],
    enabled: can("listUnits"),
    staleTime: 60_000,
    queryFn: () => listUnits({ implements: "vms.archive/1", limit: limits.pageMax, ...domain }),
  });
  const schedules = useQuery({
    ...schedulesQuery,
    enabled: can("listSchedules"),
    staleTime: 60_000,
  });
  const licenses = useQuery({
    queryKey: ["licenses", domainId],
    enabled: can("listLicenses") && domainId !== null,
    staleTime: 60_000,
    queryFn: () => listLicenses(domain),
  });

  const all = archives.data?.items ?? [];
  const byId = new Map(all.map((a) => [a.uid, a]));
  const specOf = (id: string) => kinds.get(byId.get(id)?.kind ?? "")?.["x-archive"];
  const lost = useNames(archives.isPending ? [] : rows.map((r) => r.archiveId).filter((id) => !byId.has(id)));
  const server = props["serverId"];
  // Хранилища сервера камеры, за ними сетевые: у них сервера нет
  const reach = server ? [...all.filter((a) => a.parentId === server), ...all.filter((a) => a.parentId === null)] : all;

  const saved = rowsOf(unit.properties, unit);
  // Хранилище режим умеет, а у этой камеры система его не включит: об этом говорит только схема камеры (NGP и «По
  // движению»). Режим, который уже стоит, остаётся в списке: к нему возвращаются
  const takes = (id: string, main: boolean, mode: RecordMode) => {
    const named = rowSchema(schema, main)?.["recordMode"]?.enum;
    if (!named || named.includes(mode)) return true;
    return saved.some((r) => r.main === main && (main || r.archiveId === id) && r.recordMode === mode);
  };
  const context: Context = {
    hasEdge: edge !== undefined,
    mainStream: streams[0]?.id ?? MAIN_STREAM,
    isSource: (id) => specOf(id)?.replicaSource === true,
    modes: (id, main = true) => {
      const spec = specOf(id);
      if (spec && !spec.admits) return [];
      return withRule(spec ? spec.recordModes.filter(isRecordMode) : [...RECORD_MODES]).filter((m) =>
        takes(id, main, m),
      );
    },
  };
  const license = licenses.data?.items.find((l) => l.kind === "archiveReplication");
  const replicates = saved.some((r) => r.recordMode === "replica");
  return {
    unit,
    props,
    rows,
    context,
    edge,
    streams,
    detectors: children.filter((c) => isOf(system, c.kind, "vms.detector/1")),
    children,
    archive: (id: string) => byId.get(id),
    archiveName: (id: string) => byId.get(id)?.name ?? lost.get(id) ?? id,
    spec: specOf,
    /** Куда ещё можно писать (закрытые для записи не в счёт); main — только то, что бывает основным */
    choices: (main: boolean) =>
      reach
        .filter((a) => takesNew(a))
        .filter((a) => context.modes(a.uid, main).some((m) => !main || m !== "backup"))
        .map((a) => a.uid),
    schedules: schedules.data?.filter((s) => !s.owner) ?? [],
    /** Лицензии на репликацию заняты: новой не включить */
    noLicense:
      !replicates &&
      license?.total != null &&
      license.used >= license.total &&
      license.owners?.includes(unit.uid) !== true,
    set: (next: Row[]) => {
      const values = toProps(next, unit);
      const scheduled = next.some((r) => !r.readOnly && r.recordMode === "sched");
      const first = schedules.data?.find((s) => !s.owner)?.id;
      values["recordScheduleId"] = scheduled ? (props["recordScheduleId"] ?? first) : undefined;
      for (const [name, value] of Object.entries(values)) editUnit(unit, ["properties", name], value);
      // Архив убрали из строк — выбор «Архив тревог» на нём снимается в том же черновике: сервер такой выбор не примет
      const alarm = alarmAfter(unit, props, rows, next);
      if (alarm) editUnit(unit, ["properties", "alarmArchiveId"], alarm.value);
    },
    /** Поле камеры можно менять: сервер закрывает и по одному (Unit.writable) */
    open: (name: string) => canEditField(system, unit, name),
    /** Поле строки есть у этой камеры. Поля нет в её схеме или оно закрыто и пусто — сервер его не хранит */
    has: (row: Row, name: keyof Row) => {
      const fields = rowSchema(schema, row.main);
      if (!fields) return true;
      const field = fields[name];
      return field !== undefined && !field["x-hidden"] && !(field.readOnly && row[name] === undefined);
    },
    /** Схема камеры закрыла поле строки: его только показывают */
    locked: (row: Row, name: string) => rowSchema(schema, row.main)?.[name]?.readOnly === true,
    setProp: (name: string, value: unknown) => editUnit(unit, ["properties", name], value),
  };
}
export type Recording = ReturnType<typeof useRecording>;
