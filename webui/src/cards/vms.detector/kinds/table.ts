import type { Values } from "../../../form/detectors/family";

/** Разделы окна у вида аналитики: порядок полей. Подпись, предел, шаг, умолчание и варианты — из схемы объекта.
 * mask — «Что закрывать маской», when — «Условия срабатывания», nn — поля «Нейросети» до файла и процессора,
 * files — у вида есть файл нейросети, scan — сканирующее окно, show — «Показ и архив», load — «Поток и нагрузка».
 * Как старая (js/det-kinds.js, DK; прототип 158). */
export interface KindTable {
  mask?: readonly string[];
  when: readonly string[];
  nn: readonly string[];
  files?: true;
  scan?: true;
  show: readonly string[];
  load: readonly string[];
}
const LOAD = ["decoder", "analysisFps"] as const;
const LOAD_W = ["decoder", "frameWidth", "analysisFps"] as const;
export const KINDS: Readonly<Record<string, KindTable>> = {
  fireSmoke: {
    when: ["fireTarget", "analysisSensitivity", "confirmFrames", "ignoreMonochrome"],
    nn: ["scanMode"],
    files: true,
    show: ["recordMask"],
    load: LOAD,
  },
  objectPresence: {
    when: ["analysisSensitivity", "confirmFrames", "objectClasses"],
    nn: ["scanMode"],
    files: true,
    show: ["recordMask"],
    load: LOAD,
  },
  pose: {
    when: [],
    nn: ["poseModel"],
    files: true,
    scan: true,
    show: ["recordTracks", "showTrackLifespan"],
    load: LOAD,
  },
  neuralCounter: {
    when: ["alarmCount", "countTrigger", "recognitionThreshold", "confirmFrames", "objectClasses"],
    nn: [],
    files: true,
    scan: true,
    show: ["showObjects"],
    load: LOAD,
  },
  ppe: {
    when: ["minPersonSize", "confirmFrames", "onePerItem"],
    nn: ["ppeNets"],
    show: ["recordMask", "showMask", "recordTracks", "showTrackLifespan"],
    load: LOAD,
  },
  fight: {
    when: ["fightThreshold", "recognitionThreshold", "distanceSensitivity", "trackingFps", "repeatPauseSec"],
    nn: ["processor"],
    show: ["recordTracks"],
    load: LOAD,
  },
  audio: { when: ["soundEvent", "noiseShare", "alarmEndSec"], nn: [], show: [], load: [] },
  queue: {
    when: ["queueMax", "reportSec", "personSizePct", "analysisSensitivity"],
    nn: [],
    show: ["showMask"],
    load: LOAD_W,
  },
  barcode: { when: ["codeType"], nn: [], files: true, show: ["recordTracks", "showTrackLifespan"], load: LOAD },
  sceneChange: {
    when: ["sceneChecks", "sceneHoldSec", "analysisSensitivity", "keyFramesOnly"],
    nn: [],
    show: [],
    load: LOAD,
  },
  humanTracker: {
    when: ["recognitionThreshold", "lostFrames", "gapFrames", "minDetections"],
    nn: ["processor"],
    show: ["recordTracks", "showTrackLifespan"],
    load: LOAD_W,
  },
  unattendedMoney: {
    when: ["recognitionThreshold", "personAwaySec", "repeatPauseSec"],
    nn: [],
    files: true,
    show: ["showObjects", "showMask"],
    load: LOAD,
  },
  floatingObjects: {
    when: ["recognitionThreshold", "objectColor", "colorThreshold", "colorOnly"],
    nn: [],
    show: [],
    load: LOAD,
  },
  heatmap: { when: [], nn: [], show: [], load: LOAD },
  privacy: { mask: ["maskParts"], when: ["confirmFrames"], nn: [], files: true, show: ["recordMask"], load: LOAD },
  waterLevel: { when: [], nn: ["waterNeural"], files: true, show: ["recordMask"], load: LOAD_W },
};

const FACE: readonly unknown[] = ["faceTV", "faceVA", "faceVL"];
/** Ключ вида в таблице: analyticsKind у detectorKind other, privacy у маскирования по людям; "" — вида в таблице нет. */
export function kindKey(values: Values, builtin: boolean): string {
  if (builtin) return "";
  const code = values["detectorKind"];
  const key = code === "other" ? values["analyticsKind"] : code === "privacy" ? "privacy" : "";
  return typeof key === "string" && KINDS[key] ? key : "";
}

/** Вид берёт поле в каком-либо разделе: так окно узнаёт, что нейросеть и процессор вида тоже свои. */
export function wants(key: string, field: string): boolean {
  const t = KINDS[key];
  if (!t) return false;
  if (field === "neuralNet") return t.files === true;
  if (field === "scanWindow") return t.scan === true;
  return [...(t.mask ?? []), ...t.when, ...t.nn, ...t.show, ...t.load].includes(field);
}

const analytics = (values: Values) => (values["detectorKind"] === "other" ? values["analyticsKind"] : undefined);
/** Каким видам окно показывает поле, кроме видов таблицы (старая DFX_WHO, ответ владельца 2026-12-14). */
export function forKind(field: string, values: Values, builtin: boolean): boolean {
  if (builtin) return false;
  const a = analytics(values);
  const lpr = values["detectorKind"] === "lpr";
  const key = kindKey(values, builtin);
  switch (field) {
    case "liveness":
    case "faceAttributes":
      return FACE.includes(a);
    case "repeatFilter":
      return FACE.includes(a) || lpr;
    case "countries":
      return lpr || a === "vehicleRR";
    case "vehicleAttributes":
      return lpr;
    case "processor":
      return a === "meta" || wants(key, "processor");
    case "scanWindow":
      return ["neural", "pose", "neuralCounter"].includes(String(a)) || wants(key, "scanWindow");
    case "neuralNet":
      return ["neural", "pose", "neuralCounter", "stoppedObject"].includes(String(a)) || wants(key, "neuralNet");
    case "neuralFilter":
      return ["tracker", "neural", "pose"].includes(String(a));
    case "sendFaceImages":
      return FACE.includes(a);
    default:
      return key !== "";
  }
}

/** Подпись переключателя называет действие: своя подпись вместо подписи схемы. */
export const VERBS = [
  "recordMask",
  "recordTracks",
  "showMask",
  "showTrackLifespan",
  "showObjects",
  "onePerItem",
  "scanMode",
  "ignoreMonochrome",
  "keyFramesOnly",
  "colorOnly",
  "waterNeural",
  "sendFaceImages",
] as const;
/** Своя подпись у вида: у драки «Кадров в секунду» — оценка драки. */
export const KIND_LABEL: Readonly<Record<string, Readonly<Record<string, "det.k.label.fightFps">>>> = {
  fight: { analysisFps: "det.k.label.fightFps" },
};
/** Подсказки полей: что делает поле. */
export const HELPS = [
  "maskParts",
  "fireTarget",
  "analysisSensitivity",
  "confirmFrames",
  "ignoreMonochrome",
  "scanMode",
  "objectClasses",
  "poseModel",
  "alarmCount",
  "countTrigger",
  "recognitionThreshold",
  "showObjects",
  "onePerItem",
  "minPersonSize",
  "fightThreshold",
  "distanceSensitivity",
  "trackingFps",
  "repeatPauseSec",
  "soundEvent",
  "noiseShare",
  "alarmEndSec",
  "queueMax",
  "reportSec",
  "personSizePct",
  "codeType",
  "waterNeural",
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
  "recordMask",
  "recordTracks",
  "showMask",
  "showTrackLifespan",
  "decoder",
  "analysisFps",
  "frameWidth",
  "processor",
  "sendFaceImages",
] as const;
/** Единица поля, если схема её не называет. */
export const UNITS: Readonly<Record<string, "pct" | "times" | "fps" | "sec" | "people" | "objects" | "frames">> = {
  recognitionThreshold: "pct",
  noiseShare: "pct",
  fightThreshold: "pct",
  personSizePct: "pct",
  colorThreshold: "pct",
  confirmFrames: "times",
  minDetections: "times",
  trackingFps: "fps",
  analysisFps: "fps",
  repeatPauseSec: "sec",
  reportSec: "sec",
  sceneHoldSec: "sec",
  personAwaySec: "sec",
  alarmEndSec: "sec",
  queueMax: "people",
  alarmCount: "objects",
  lostFrames: "frames",
  gapFrames: "frames",
};

/** Нет поля — особый смысл: у списка для него своя строка. */
export const ANY: Readonly<Record<string, "det.k.any.soundEvent">> = { soundEvent: "det.k.any.soundEvent" };
/** Нет поля — выбраны все варианты. */
export const CHIPS_ALL: readonly string[] = ["sceneChecks"];
/** Нет поля — умолчание вида. */
export const CHIPS_DEFAULT: Readonly<Record<string, readonly string[]>> = { maskParts: ["head"] };

/** Поле показано, только когда оно нужно. get — значение с умолчанием. */
export function isShown(key: string, field: string, get: (name: string) => unknown): boolean {
  if (field === "noiseShare" || (field === "alarmEndSec" && key === "audio")) return get("soundEvent") !== "lost";
  if (field === "colorThreshold" || field === "colorOnly") {
    const color = get("objectColor");
    return color !== "none" && color !== undefined;
  }
  return true;
}

/** Все поля вида из таблицы: черновик и план знают, что поле окна. */
export const KIND_FIELDS: readonly string[] = [
  ...new Set(Object.values(KINDS).flatMap((t) => [...(t.mask ?? []), ...t.when, ...t.nn, ...t.show, ...t.load])),
];

/** Номера классов: «1, 10» → [1, 10]; ошибка — ключ словаря и пределы. */
export function parseClasses(
  raw: string,
  lo: number,
  hi: number,
  max: number,
): { value: number[] } | { error: "det.k.classes.bad" | "det.k.classes.many" } {
  const out: number[] = [];
  for (const part of raw.split(/[,;\s]+/).filter(Boolean)) {
    const n = Number(part);
    if (!/^\d+$/.test(part) || n < lo || n > hi) return { error: "det.k.classes.bad" };
    if (!out.includes(n)) out.push(n);
  }
  return out.length > max ? { error: "det.k.classes.many" } : { value: out };
}
