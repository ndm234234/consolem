import { isRecord } from "../../../core/draft/draft";
import { entries, isReadOnly, solve, widgetOf, type Entry, type FieldSchema } from "../../schema";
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

// ── Свойства видов аналитики (прототип 158, старая js/det-kinds.js: DK, dkWiz…) ──
// Порядок полей формы — как разделы окна детектора: условия, нейросеть, показ и архив, поток и нагрузка; остальное — по схеме
const ORDER: Readonly<Record<string, readonly string[]>> = {
  fireSmoke: [
    "fireTarget",
    "analysisSensitivity",
    "confirmFrames",
    "ignoreMonochrome",
    "scanMode",
    "recordMask",
    "decoder",
    "analysisFps",
  ],
  objectPresence: [
    "analysisSensitivity",
    "confirmFrames",
    "objectClasses",
    "scanMode",
    "recordMask",
    "decoder",
    "analysisFps",
  ],
  pose: ["poseModel", "recordTracks", "showTrackLifespan", "decoder", "analysisFps"],
  neuralCounter: [
    "alarmCount",
    "countTrigger",
    "recognitionThreshold",
    "confirmFrames",
    "objectClasses",
    "showObjects",
    "decoder",
    "analysisFps",
  ],
  ppe: [
    "minPersonSize",
    "confirmFrames",
    "onePerItem",
    "ppeNets",
    "recordMask",
    "showMask",
    "recordTracks",
    "showTrackLifespan",
    "decoder",
    "analysisFps",
  ],
  fight: [
    "fightThreshold",
    "recognitionThreshold",
    "distanceSensitivity",
    "trackingFps",
    "repeatPauseSec",
    "processor",
    "recordTracks",
    "decoder",
    "analysisFps",
  ],
  audio: ["soundEvent", "noiseShare", "alarmEndSec"],
  queue: [
    "queueMax",
    "reportSec",
    "personSizePct",
    "analysisSensitivity",
    "showMask",
    "decoder",
    "frameWidth",
    "analysisFps",
  ],
  barcode: ["codeType", "recordTracks", "showTrackLifespan", "decoder", "analysisFps"],
  sceneChange: ["sceneChecks", "sceneHoldSec", "analysisSensitivity", "keyFramesOnly", "decoder", "analysisFps"],
  humanTracker: [
    "recognitionThreshold",
    "lostFrames",
    "gapFrames",
    "minDetections",
    "processor",
    "recordTracks",
    "showTrackLifespan",
    "decoder",
    "frameWidth",
    "analysisFps",
  ],
  unattendedMoney: [
    "recognitionThreshold",
    "personAwaySec",
    "repeatPauseSec",
    "showObjects",
    "showMask",
    "decoder",
    "analysisFps",
  ],
  floatingObjects: ["recognitionThreshold", "objectColor", "colorThreshold", "colorOnly", "decoder", "analysisFps"],
  heatmap: ["decoder", "analysisFps"],
  waterLevel: ["waterNeural", "recordMask", "decoder", "frameWidth", "analysisFps"],
};
/** Поля, которые форма по схеме не умеет: их задают в окне детектора, форма называет их строкой. */
export const LATER: readonly string[] = ["ppeNets", "minPersonSize", "objectClasses"];
/** Все варианты выбраны, пока поля нет: последний снять нельзя. */
export const ALL_CHOSEN: readonly string[] = ["sceneChecks"];
const orderOf = ({ values }: Choice) => {
  const kind = values["analyticsKind"];
  return ORDER[typeof kind === "string" ? kind : ""] ?? [];
};

/** Форма вида по схеме семейства. null — сервер не назвал свойства этого вида: схема ничего не прячет. */
export function formOf(schema: FieldSchema, choice: Choice): { schema: FieldSchema; list: Entry[] } | null {
  const solved = solve(schema, choice.values);
  if (!Object.values(solved.properties ?? {}).some((p) => p["x-hidden"])) return null;
  const manual = isMask(choice) ? MASK : [];
  const order = orderOf(choice);
  const at = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  const list = entries(solved)
    // Вложенный объект (файл нейросети) форма не рисует: его задают в окне детектора, как в старой
    .filter(([name]) => !SKIP.has(name) && !SHAPES.has(name) && !manual.includes(name) && !LATER.includes(name))
    .filter(([, p]) => !isReadOnly(p, true) && widgetOf(p) !== "group")
    .map((e, i) => [e, i] as const)
    .toSorted(([a, i], [b, j]) => at(a[0]) - at(b[0]) || i - j)
    .map(([e]) => e);
  return { schema: solved, list };
}

/** Поле нужно при этих значениях: зависимое прячется, как в окне детектора (старая dkWizShown). */
export function isShown({ values }: Pick<Choice, "values">, name: string, value: (name: string) => unknown): boolean {
  if (name === "noiseShare" || (name === "alarmEndSec" && values["analyticsKind"] === "audio"))
    return value("soundEvent") !== "lost";
  if (name === "colorThreshold" || name === "colorOnly") {
    const color = value("objectColor");
    return !!color && color !== "none";
  }
  if (name === "sendFaceImages") return !!value("externalRecognizer");
  return true;
}
/** Поля формы, которые сейчас не видны: в черновике остаются, к серверу не идут. */
export function hiddenOf(schema: FieldSchema, choice: Choice, values: Values): string[] {
  const form = formOf(schema, choice);
  if (!form) return [];
  const value = (name: string) => values[name] ?? byDefault(form.schema, name);
  return form.list.map(([name]) => name).filter((name) => !isShown(choice, name, value));
}

/** Что действует, пока поле не тронули. Маска: нет поля — только голова, запись маски включена;
 * «Что проверять» — все проверки. */
export function byDefault(schema: FieldSchema, name: string): unknown {
  const p = schema.properties?.[name];
  if (p?.default !== undefined) return p.default;
  if (ALL_CHOSEN.includes(name) && p?.items?.enum) return [...p.items.enum];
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
