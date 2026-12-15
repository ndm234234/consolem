// ── «Сбросить к умолчаниям…» и «Применить к другим…» детектора: что меняется ──
// Правила старой (js/det-actions.js, прототип 157: C15, C16). Решения — docs/react-decisions.md, ОД-1
import { isRecord, same } from "../../../core/draft/draft";
import type { Values } from "../../../form/detectors/family";
import { pass, VISUAL, type FieldChecks, type Passing, type Why } from "../../../form/detectors/passField";
import type { FieldSchema } from "../../../form/schema";
import { KIND_FIELDS, kindKey, wants } from "../kinds/table";

export type GroupId = "cond" | "mask" | "nn" | "faces" | "arch" | "stream" | "labels" | "alarm" | "visual";
const FACES: readonly unknown[] = ["faceTV", "faceVA", "faceVL", "vehicleRR"];
const NEURAL: readonly unknown[] = ["neural", "pose", "neuralCounter", "stoppedObject", "tracker", "meta"];

const analytics = (v: Values) => (v["detectorKind"] === "other" ? v["analyticsKind"] : undefined);
const hasFaces = (v: Values) => FACES.includes(analytics(v)) || v["detectorKind"] === "lpr";
function hasNeural(v: Values) {
  const key = kindKey(v, v["builtin"] === true);
  return (
    hasFaces(v) ||
    NEURAL.includes(analytics(v)) ||
    ["neuralNet", "processor", "ppeNets", "waterNeural"].some((f) => wants(key, f))
  );
}

/** Поля групп; «Условия и пороги» — всё, чего нет в других. Порядок — как в окне. */
const GROUPS: readonly (readonly [GroupId, readonly string[], ((v: Values) => boolean)?])[] = [
  [
    "cond",
    [
      "sensitivity",
      "confidence",
      "classes",
      "minDurationSec",
      "minTriggers",
      "crowdHoldSec",
      "crowdMin",
      "detectUnattendedObjects",
      "direction",
      "similarSearch",
      "similarTrackSec",
      "stillSec",
      "stopTimeSec",
      "stopWaitSec",
      "metaQueries",
      "metaThreshold",
      "metaFrames",
      "metaFps",
      "metaSearch",
      "metaSkipSimilar",
      "metaDiff",
      "alarmEndSec",
      "abandonedSensitivity",
      "objectSpeed",
      "analysisFps",
      "autoSensitivity",
      "longTimeUnattended",
      "longTimeIdleSec",
      "indoorCount",
      "indoorMax",
      "indoorStart",
      "params",
      "ruleParams",
      "cameraPosition",
      "frameWidth",
      "fireTarget",
      "scanMode",
      "ignoreMonochrome",
      "confirmFrames",
      "analysisSensitivity",
      "alarmCount",
      "countTrigger",
      "recognitionThreshold",
      "objectClasses",
      "onePerItem",
      "minPersonSize",
      "trackingFps",
      "repeatPauseSec",
      "fightThreshold",
      "distanceSensitivity",
      "soundEvent",
      "noiseShare",
      "queueMax",
      "reportSec",
      "personSizePct",
      "codeType",
      "sceneChecks",
      "sceneHoldSec",
      "keyFramesOnly",
      "lostFrames",
      "gapFrames",
      "minDetections",
      "personAwaySec",
      "colorThreshold",
      "colorOnly",
      "objectColor",
    ],
  ],
  ["mask", ["maskParts"], (v) => wants(kindKey(v, v["builtin"] === true), "maskParts")],
  [
    "nn",
    [
      "neuralNet",
      "neuralFilter",
      "processor",
      "decoder",
      "externalRecognizer",
      "poseModel",
      "ppeNets",
      "waterNeural",
      "sendFaceImages",
    ],
    hasNeural,
  ],
  [
    "faces",
    [
      "liveness",
      "faceAttributes",
      "repeatFilter",
      "countries",
      "vehicleAttributes",
      "checkLists",
      "lists",
      "biometricData",
    ],
    hasFaces,
  ],
  ["arch", ["recordMask", "recordTracks", "showMask", "showTracks", "showTrackLifespan", "showObjects"]],
  ["stream", ["stream"]],
  ["labels", ["labels"]],
  ["alarm", ["alarmKinds"]],
  ["visual", [...VISUAL]],
];
/** Группы окна «Применить к другим» у этого вида. */
export const groupsOf = (values: Values): GroupId[] =>
  GROUPS.flatMap(([id, , has]) => (!has || has(values) ? [id] : []));
/** Отмечены сразу: все, кроме зон — их задают по кадру каждой камеры. */
export const firstGroups = (values: Values): ReadonlySet<GroupId> =>
  new Set(groupsOf(values).filter((id) => id !== "visual"));
/** Поля отмеченных групп. */
export const fieldsOf = (groups: ReadonlySet<GroupId>): string[] =>
  GROUPS.flatMap(([id, fields]) => (groups.has(id) ? fields : []));

/** Поля, которые сервер принимает у любого вида, хотя окно показывает их не всем (старая DAC_SHARED) */
const SHARED: ReadonlySet<string> = new Set([
  "maskParts",
  "recordMask",
  "showMask",
  "recordTracks",
  "showTrackLifespan",
  "frameWidth",
  "alarmEndSec",
  "analysisFps",
  "decoder",
  "processor",
]);
/** Поле только своего вида аналитики: чужое сервер отклонит (notThisKind). */
export const ownOnly = (field: string) =>
  (KIND_FIELDS.includes(field) || field === "sendFaceImages") && !SHARED.has(field);

/** Правка для сервера: он сливает объекты, поэтому лишний ключ получателя уходит как null. */
export function mergeFor(now: unknown, next: unknown): unknown {
  if (!isRecord(now) || !isRecord(next)) return next ?? null;
  const gone = Object.keys(now).filter((key) => next[key] === undefined);
  return Object.fromEntries([
    ...gone.map((key) => [key, null] as const),
    ...Object.entries(next).flatMap(([key, v]) => (v === undefined ? [] : [[key, mergeFor(now[key], v)] as const])),
  ]);
}

interface Side {
  values: Values;
  /** Схема, решённая по значениям */
  schema: FieldSchema;
}
export interface Change {
  /** Поля, которые изменятся */
  fields: string[];
  after: Values;
  patch: Record<string, unknown>;
  skip: { field: string; why: Why }[];
}
/** Что получит детектор to от детектора from. */
export async function copyChange(
  fields: readonly string[],
  from: Side,
  to: Side,
  passing: Passing,
  checks: FieldChecks,
): Promise<Change> {
  const after: Record<string, unknown> = { ...to.values };
  const out: Change = { fields: [], after, patch: {}, skip: [] };
  const mine = from.schema.properties ?? {};
  const theirs = to.schema.properties;
  for (const field of fields) {
    if (theirs && !theirs[field]) continue;
    if (ownOnly(field) && (mine[field]?.["x-hidden"] || theirs?.[field]?.["x-hidden"])) continue;
    const r = await pass(field, from.values[field], passing, checks);
    if ("why" in r) {
      out.skip.push({ field, why: r.why });
      continue;
    }
    if (same(to.values[field], r.v)) continue;
    out.fields.push(field);
    out.patch[field] = mergeFor(to.values[field], r.v);
    after[field] = r.v;
  }
  return out;
}
