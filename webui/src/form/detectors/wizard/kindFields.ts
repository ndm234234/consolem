import { isRecord } from "../../../core/draft/draft";
import { entries, isReadOnly, solve, type Entry, type FieldSchema } from "../../schema";
import type { Values } from "../family";
import type { Choice } from "./plan";

// Поля, которые мастер задаёт сам, и фигуры на кадре: их рисуют в окне детектора
const SKIP: ReadonlySet<string> = new Set([
  "zone",
  "extraZones",
  "zoneTo",
  "stream",
  "serverId",
  "labels",
  "builtin",
  "template",
  "detectorKind",
  "analyticsKind",
  "enabled",
  "params",
  "alarmKinds",
  "name",
  "ruleParams",
]);
const SHAPES: ReadonlySet<string> = new Set([
  "objectSize",
  "plateWidth",
  "humanSize",
  "speedCalibArea",
  "scanWindow",
  "levelingRods",
  "peopleZone",
  "waterGauge",
]);
/** Части тела маскирования по людям: сверху вниз. */
export const MASK_ORDER = ["head", "shoulders", "forearms", "hands", "body", "hips", "shins", "feet"] as const;
// У маскирования эти поля рисует мастер сам
const MASK: readonly string[] = ["maskParts", "recordMask"];

export const isMask = ({ values }: Choice) => values["detectorKind"] === "privacy";

/** Форма вида по схеме семейства. null — сервер не назвал свойства этого вида: схема ничего не прячет. */
export function formOf(schema: FieldSchema, choice: Choice): { schema: FieldSchema; list: Entry[] } | null {
  const solved = solve(schema, choice.values);
  if (!Object.values(solved.properties ?? {}).some((p) => p["x-hidden"])) return null;
  const manual = isMask(choice) ? MASK : [];
  const list = entries(solved).filter(
    ([name, p]) => !SKIP.has(name) && !SHAPES.has(name) && !manual.includes(name) && !isReadOnly(p, true),
  );
  return { schema: solved, list };
}

/** Что действует, пока поле не тронули. Маска: нет поля — только голова, запись маски включена. */
export function byDefault(schema: FieldSchema, name: string): unknown {
  const p = schema.properties?.[name];
  if (p?.default !== undefined) return p.default;
  return name === "maskParts" ? ["head"] : name === "recordMask" ? true : undefined;
}

/** Части тела по порядку: известные — сверху вниз, остальные — за ними. */
export function maskParts(schema: FieldSchema): string[] {
  const codes = (schema.properties?.["maskParts"]?.items?.enum ?? []).map(String);
  const known: readonly string[] = MASK_ORDER;
  return [...known.filter((c) => codes.includes(c)), ...codes.filter((c) => !known.includes(c))];
}

/** Сколько свойств изменено: поля правила Profile M — каждое отдельно. */
export function changedCount(values: Values): number {
  const { ruleParams, ...rest } = values;
  return Object.keys(rest).length + (isRecord(ruleParams) ? Object.keys(ruleParams).length : 0);
}
