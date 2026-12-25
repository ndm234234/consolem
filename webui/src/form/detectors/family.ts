import { isRecord } from "../../core/draft/draft";
import type { Unit } from "../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../schema";

export type Values = Readonly<Record<string, unknown>>;
const FAMILIES = [
  "motion",
  "linecross",
  "lpr",
  "crowd",
  "abandoned",
  "tracker",
  "neural",
  "meta",
  "operatorControl",
  "visitors",
  "face",
  "people",
  "water",
  "other",
] as const;
type Family = (typeof FAMILIES)[number];

const OWN: ReadonlySet<unknown> = new Set(["motion", "linecross", "lpr", "crowd", "abandoned"]);
const ANALYTICS: Record<string, Family> = {
  tracker: "tracker",
  neural: "neural",
  meta: "meta",
  operatorControl: "operatorControl",
  visitorsCounter: "visitors",
  faceTV: "face",
  faceVA: "face",
  faceVL: "face",
  peopleCounter: "people",
  waterLevel: "water",
};
/** Семейство: какие настройки показывает окно детектора. */
export function familyOf({ detectorKind, analyticsKind }: Values): Family {
  if (OWN.has(detectorKind)) return FAMILIES.find((f) => f === detectorKind) ?? "other";
  return (typeof analyticsKind === "string" && ANALYTICS[analyticsKind]) || "other";
}

/** Настройки детектора: у карточки — черновик объекта, у мастера — вид, которого ещё нет. */
export interface Settings {
  family: Family;
  values: Values;
  builtin: boolean;
  /** Что камера умеет сама; null — детектор на сервере */
  option: DetectorOption | null;
  domainId: string | null;
  /** Детектора ещё нет */
  fresh?: boolean;
  /** Потоки камеры: код и имя */
  streams: readonly { id: string; name: string }[];
  /** Это поле можно менять: сервер закрывает и по одному (Unit.writable) */
  open: (name: string) => boolean;
  /** Поле есть у этого детектора */
  has: (name: string) => boolean;
  /** Подпись поля */
  label: (name: string) => string;
  /** byDefault — что действует, пока поля нет: такое значение не задаём */
  set: (name: string, value: unknown, byDefault?: unknown) => void;
}

/** Хоть одно из полей, которые есть у детектора, закрыто: одно действие меняет их вместе. */
export const isShut = ({ has, open }: Pick<Settings, "has" | "open">, ...names: readonly string[]) =>
  names.some((name) => has(name) && !open(name));
/** Фигуры на кадре правят. Одно рисование меняет и зону, и исключения, поэтому закрытое поле закрывает его целиком. */
export const canDraw = (settings: Settings) => !isShut(settings, "zone", "extraZones", "zoneTo", "speedCalibArea");

/** Встроенный детектор камеры: свойство detectorOptions. */
export interface DetectorOption {
  template: string;
  name: string;
  kind: string;
  sensitivityMin: number | null;
  sensitivityMax: number | null;
  /** Шаблоны, с которыми камера его не включит */
  conflicts: string[];
  /** Виды серверных детекторов, с которыми он не работает на этой камере (detectorKind, analyticsKind) */
  serverConflicts: string[];
  /** Правило ONVIF Profile M: настройки правила задаёт устройство */
  profileM: boolean;
  /** Схема настроек правила Profile M; null — устройство не назвало */
  ruleSchema: FieldSchema | null;
}
const num = (v: unknown) => (typeof v === "number" ? v : null);

export function optionsOf(camera: Pick<Unit, "properties">): DetectorOption[] {
  const list = camera.properties["detectorOptions"];
  if (!Array.isArray(list)) return [];
  return list.filter(isRecord).map((o) => ({
    template: String(o["template"]),
    name: typeof o["name"] === "string" ? o["name"] : String(o["template"]),
    kind: typeof o["kind"] === "string" ? o["kind"] : "other",
    sensitivityMin: num(o["sensitivityMin"]),
    sensitivityMax: num(o["sensitivityMax"]),
    conflicts: Array.isArray(o["conflicts"]) ? o["conflicts"].map(String) : [],
    serverConflicts: Array.isArray(o["serverConflicts"]) ? o["serverConflicts"].map(String) : [],
    profileM: o["profileM"] === true,
    ruleSchema: isRecord(o["ruleSchema"]) ? ruleFields(o["ruleSchema"]) : null,
  }));
}

/** Схема правила от устройства: подпись поля — title, порядок — как у устройства. */
function ruleFields(schema: Record<string, unknown>): FieldSchema {
  const own = isRecord(schema["properties"]) ? schema["properties"] : {};
  const properties = Object.fromEntries(
    Object.entries(own).flatMap(([name, p], i): [string, FieldSchema][] => {
      if (!isRecord(p)) return [];
      const field = p as FieldSchema;
      return [[name, { ...field, "x-label": field["x-label"] ?? { text: field.title ?? name }, "x-ui-order": i }]];
    }),
  );
  return { type: "object", properties };
}

/** Виды аналитики, которые не работают на одном сервере с этим (x-conflicts схемы — в обе стороны). */
export function rivals(conflicts: Readonly<Record<string, readonly string[]>> | undefined, code: unknown): string[] {
  if (typeof code !== "string" || !conflicts) return [];
  const back = Object.keys(conflicts).filter((k) => conflicts[k]?.includes(code));
  return [...new Set([...(conflicts[code] ?? []), ...back])];
}

/** Поле тонкой настройки: у каких семейств есть и что действует, пока его нет. */
export interface FineField {
  name: string;
  families: readonly Family[];
  type: "number" | "switch" | "select" | "range" | "size" | "quad" | "stream";
  byDefault?: unknown;
  min?: number;
  max?: number;
  step?: number;
  /** Видно, когда это включено */
  needs?: string;
  /** Не видно, когда это включено */
  unless?: string;
  /** Только у нового детектора: на карточке у поля свой раздел */
  fresh?: true;
}
const TRACKERS = ["tracker", "neural"] as const;
const FINE: readonly FineField[] = [
  {
    name: "stream",
    type: "stream",
    families: ["motion", "tracker", "neural", "linecross", "lpr", "crowd", "abandoned", "operatorControl"],
  },
  {
    name: "analysisFps",
    type: "number",
    families: ["motion", "tracker"],
    min: 0.1,
    max: 100,
    step: 0.1,
    byDefault: 12,
  },
  { name: "alarmEndSec", type: "number", families: ["motion", "abandoned", "crowd"], min: 0, max: 600, byDefault: 10 },
  { name: "frameWidth", type: "select", families: ["motion", "tracker", "neural"], byDefault: 1280 },
  { name: "cameraPosition", type: "select", families: TRACKERS, byDefault: "wall" },
  { name: "detectUnattendedObjects", type: "switch", families: ["tracker"], byDefault: true },
  { name: "autoSensitivity", type: "switch", families: ["tracker"], byDefault: false },
  {
    name: "abandonedSensitivity",
    type: "number",
    families: ["tracker"],
    min: 1,
    max: 100,
    byDefault: 9,
    needs: "detectUnattendedObjects",
    unless: "autoSensitivity",
  },
  {
    name: "longTimeUnattended",
    type: "switch",
    families: ["tracker"],
    byDefault: false,
    needs: "detectUnattendedObjects",
  },
  {
    name: "longTimeIdleSec",
    type: "number",
    families: ["tracker"],
    min: 15,
    max: 1800,
    byDefault: 60,
    needs: "longTimeUnattended",
  },
  { name: "objectSpeed", type: "range", families: ["tracker", "neural", "linecross"], min: 0, max: 500 },
  { name: "minTriggers", type: "number", families: ["neural"], min: 2, max: 100, byDefault: 6 },
  { name: "scanWindow", type: "size", families: ["neural"], fresh: true },
  { name: "similarSearch", type: "switch", families: ["neural"], byDefault: false },
  {
    name: "similarTrackSec",
    type: "number",
    families: ["neural"],
    min: 0,
    max: 3600,
    byDefault: 0,
    needs: "similarSearch",
  },
  { name: "speedCalibArea", type: "quad", families: ["lpr"] },
];

/** Поля тонкой настройки, которые видны сейчас. Встроенный детектор считает камера: у него их нет. */
export function fineFields({ family, values, builtin, has, streams, fresh = false }: Settings): FineField[] {
  if (builtin) return [];
  const own = FINE.filter(
    (f) =>
      f.families.includes(family) && has(f.name) && (f.type !== "stream" || streams.length > 0) && (!f.fresh || fresh),
  );
  const on = (name: string): boolean => {
    const f = own.find((x) => x.name === name);
    return !!f && (values[name] ?? f.byDefault) === true && (!f.needs || on(f.needs));
  };
  return own.filter((f) => (!f.needs || on(f.needs)) && !(f.unless && on(f.unless)));
}

export const SIZED: readonly Family[] = ["motion", "linecross", "tracker", "neural", "abandoned"];
