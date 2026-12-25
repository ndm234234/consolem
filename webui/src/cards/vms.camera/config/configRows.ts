import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown, type Draft, type Path, isRecord } from "../../../core/draft/draft";
import { isWritable } from "../../../core/kinds/abilities";
import { isReadOnly, solve, type FieldSchema } from "../../../form/schema";
import { draftValues } from "../../../form/useUnitSchema";

/** Значения, которые сообщила команда defaults или readConfig. */
export interface Reported {
  streams: readonly Readonly<Record<string, unknown>>[];
  /** Параметры камеры; у defaults их нет: умолчания — в схеме */
  properties: Readonly<Record<string, unknown>> | null;
}
/** Что изменится: параметр камеры или её потока. */
export interface ConfigRow {
  unit: Unit;
  path: Path;
  field: FieldSchema;
  from: unknown;
  to: unknown;
}
type Drafts = Readonly<Record<string, Draft>>;
// Качество потока не задано — «Высокое»
const QUALITY = 5;
const STREAM_FIELDS = ["res", "fps", "codec", "codecProfile", "bitrateMode", "bitrateKbps", "quality", "gopFrames"];

export function readReported(result: Readonly<Record<string, unknown>>): Reported {
  const { streams, properties } = result;
  return {
    streams: Array.isArray(streams) ? streams.filter(isRecord) : [],
    properties: isRecord(properties) ? properties : null,
  };
}

export function configRows(
  camera: Unit,
  cameraSchema: FieldSchema,
  streams: readonly Unit[],
  streamSchema: FieldSchema,
  drafts: Drafts,
  { streams: reported, properties }: Reported,
): ConfigRow[] {
  const rows: ConfigRow[] = [];
  const add = (unit: Unit, name: string, field: FieldSchema, to: unknown) => {
    const path = ["properties", name];
    const from = shown(unit, drafts[unit.uid], path) ?? (name === "quality" ? QUALITY : undefined);
    // Закрытое поле сервер не примет: в план его не кладём
    if (!isWritable(unit, name)) return;
    if (to !== undefined && !same(from ?? field.default, to)) rows.push({ unit, path, field, from, to });
  };
  for (const stream of streams) {
    const now = reported.find((r) => r["uid"] === stream.uid);
    for (const name of STREAM_FIELDS) {
      const field = streamSchema.properties?.[name];
      if (now && field) add(stream, name, field, now[name]);
    }
  }
  // Сброс сам включает режим "console": какие поля откроются, решает схема в этом режиме
  const schema = solve(cameraSchema, { ...draftValues(camera, drafts[camera.uid]), streamsMode: "console" });
  for (const [name, field] of Object.entries(schema.properties ?? {})) {
    if (!field["x-dev"] || field["x-hidden"] || isReadOnly(field)) continue;
    add(camera, name, field, properties ? properties[name] : field.default);
  }
  return rows;
}
