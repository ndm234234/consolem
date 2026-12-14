// ── Копия детекторов камеры на другие камеры («Применить к другим…» камеры) ──
// Правка старой cc82b662 (dacCamPlan, js/det-actions.js): новый детектор получает вид источника и его настройки, кроме
// зон, размеров на кадре, поддетекторов и «Включён» (новый включён). Что не подходит камере или серверу получателя,
// пропускается с причиной. Детектор того же вида и имени у получателя не меняется. Те же правила пропуска полей нужны и
// «Применить к другим…» детектора (dacPass старой): docs/react-decisions.md, «Перенос правок Максима — 2026-12-14, камера»
import type { Unit, UnitCreate } from "../../../core/api/gen/contract.schemas";
import { isRecord, same } from "../../../core/draft/draft";
import { modelOf } from "../../../core/units/modelOf";
import { optionsOf } from "../../../form/detectors/family";
import { refusalOf, worldOf, type Choice, type Refusal } from "../../../form/detectors/wizard/plan";
import type { FieldSchema } from "../../../form/schema";

/** Не копируются никогда: вид задаёт новый детектор сам, сервер — камера, «Включён» — новый включён */
const NEVER: ReadonlySet<string> = new Set([
  "detectorKind",
  "analyticsKind",
  "builtin",
  "template",
  "serverId",
  "enabled",
  "trackedObjectsMax",
]);
/** Зоны и размеры на кадре: их задают по кадру каждой камеры */
const VISUAL: ReadonlySet<string> = new Set([
  "zone",
  "extraZones",
  "zoneTo",
  "objectSize",
  "plateWidth",
  "humanSize",
  "speedCalibArea",
  "scanWindow",
  "levelingRods",
  "objectCalibration",
  "peopleZone",
  "waterGauge",
]);
const NEURAL = ["neuralNet", "neuralFilter", "ppeNets"] as const;

/** Сервер получателя: система, устройства для нейросети. */
export interface ServerFacts {
  uid: string;
  name: string;
  os: string;
  devices: readonly { id: string; kind: string }[];
}
type WhyKey =
  | "exists"
  | "builtinModel"
  | "listsDomain"
  | "noDevice"
  | "otherRecognizer"
  | "noProcessor"
  | "windows"
  | "noFile"
  | "checkFailed"
  | "fileProc"
  | "noStream";
/** Причина словами: ключ copy.det.why.<key> или готовый текст (причина мастера). */
export type Why = { key: WhyKey; params?: Record<string, string> } | { text: string };
export interface Recipient {
  camera: Unit;
  server: ServerFacts | null;
  streams: readonly Unit[];
  /** Детекторы камеры */
  detectors: readonly Unit[];
}
export interface Source {
  detector: Unit;
  camera: Unit;
  streams: readonly Unit[];
  /** Схема детектора, решённая по его свойствам */
  fields: FieldSchema;
}
/** Что получит одна камера. refuse — детектор не создаётся. */
export interface Result {
  create?: UnitCreate;
  /** Поля, которые не перейдут: подпись и причина */
  skip: { field: string; why: Why }[];
  refuse?: Why;
  /** Детекторы этого вида с другим именем у получателя */
  also: string[];
}
/** Ответ сервера о файле нейросети. */
export type FileCheck = { processors?: readonly string[] } | { error: unknown; notFound: boolean };
export interface Checks {
  /** neural.checkModel на сервере получателя: один файл на сервере — один запрос на окно */
  file: (server: ServerFacts, path: string) => Promise<FileCheck>;
  /** Сервер внешнего распознавателя */
  recognizerServer: (uid: string) => Promise<string | undefined>;
  /** Подписи значений: устройство декодера, процессор */
  valueText: (field: string, value: unknown) => string;
  /** Текст ошибки сервера */
  problemText: (error: unknown) => string;
  /** Причина мастера «Добавить детекторы» словами */
  refusalText: (refusal: Refusal) => string;
  conflicts: Readonly<Record<string, readonly string[]>> | undefined;
  offline: readonly Unit[];
}

/** Поля источника, которые переходят: значение есть, поле этого вида (не скрыто схемой), не зона и не вид. */
export function copiedFields(source: Pick<Source, "detector" | "fields">): string[] {
  const props = source.fields.properties ?? {};
  return Object.entries(source.detector.properties).flatMap(([name, value]) =>
    value === undefined || value === null || NEVER.has(name) || VISUAL.has(name) || props[name]?.["x-hidden"] === true
      ? []
      : [name],
  );
}

const pairOf = ({ properties: p }: Unit) => [p["detectorKind"] ?? null, p["analyticsKind"] ?? null];
const kindOk = (server: ServerFacts, kind: unknown) =>
  kind === "auto" || kind === "cpu" || server.devices.some((d) => d.kind === kind);
const why = (key: WhyKey, params?: Record<string, string>): Why => (params ? { key, params } : { key });
const fileName = (path: string) => path.split(/[\\/]/).at(-1) ?? path;

/** Файлы нейросети поля: у средств защиты — сегментация и классификация. */
function filesOf(field: string, value: Record<string, unknown>): string[] {
  if (field !== "ppeNets") return typeof value["file"] === "string" && value["file"] ? [value["file"]] : [];
  const parts = Array.isArray(value["classification"]) ? value["classification"].filter(isRecord) : [];
  return [value["segmentation"], ...parts.map((p) => p["file"])].filter(
    (f): f is string => typeof f === "string" && !!f,
  );
}

/** Поток источника — у получателя по роли или имени; нет такого потока — причина. */
function streamOf(value: unknown, from: readonly Unit[], to: readonly Unit[]): { v: unknown } | { why: Why } {
  const id = (u: Unit) => u.properties["streamId"] ?? u.uid;
  const own = from.find((s) => id(s) === value || s.uid === value);
  if (!own) return { v: value };
  const role = own.properties["role"];
  const theirs = to.find((s) => (role !== undefined && s.properties["role"] === role) || s.name === own.name);
  if (!theirs) return { why: why("noStream", { name: own.name }) };
  // Значение — как у источника: код потока или uid
  return { v: value === own.uid ? theirs.uid : id(theirs) };
}

/** Одно поле для одного получателя: {v} — перейдёт, {why} — не перейдёт и почему. */
async function pass(
  field: string,
  value: unknown,
  source: Source,
  to: Recipient,
  checks: Checks,
): Promise<{ v: unknown } | { why: Why }> {
  const server = to.server;
  if (field === "lists" && to.camera.domainId !== source.camera.domainId) return { why: why("listsDomain") };
  if (field === "decoder" && server && !kindOk(server, value))
    return { why: why("noDevice", { srv: server.name, dev: checks.valueText(field, value) }) };
  if (field === "processor" && server && !server.devices.some((d) => d.id === value))
    return { why: why("noDevice", { srv: server.name, dev: String(value) }) };
  if (field === "externalRecognizer" && typeof value === "string" && server) {
    const own = await checks.recognizerServer(value);
    if (own && own !== server.uid) return { why: why("otherRecognizer") };
  }
  if ((NEURAL as readonly string[]).includes(field) && isRecord(value) && server) {
    const proc = value["processor"];
    if (typeof proc === "string" && !kindOk(server, proc))
      return { why: why("noProcessor", { srv: server.name, proc: checks.valueText(`${field}.processor`, proc) }) };
    // Первый негодный файл — причина пропуска
    for (const file of filesOf(field, value)) {
      if (server.os === "windows") return { why: why("windows", { srv: server.name }) };
      const answer = await checks.file(server, file);
      if ("error" in answer)
        return {
          why: answer.notFound
            ? why("noFile", { file, srv: server.name })
            : why("checkFailed", { srv: server.name, err: checks.problemText(answer.error) }),
        };
      const on = typeof proc === "string" ? proc : "cpu";
      if (answer.processors && !answer.processors.includes(on))
        return {
          why: why("fileProc", {
            srv: server.name,
            file: fileName(file),
            proc: checks.valueText(`${field}.processor`, on),
          }),
        };
    }
  }
  if (field === "stream") return streamOf(value, source.streams, to.streams);
  return { v: value };
}

/** Чем камера не подходит виду — та же причина, что в мастере «Добавить детекторы» (повтор вида разрешён). */
function refusal(source: Source, to: Recipient, checks: Checks): Why | null {
  const p = source.detector.properties;
  const template = typeof p["template"] === "string" ? p["template"] : undefined;
  const builtin = p["builtin"] === true;
  const values: Choice["values"] = builtin
    ? { detectorKind: p["detectorKind"], builtin: true, template }
    : p["detectorKind"] === "other" && p["analyticsKind"] !== undefined
      ? { detectorKind: "other", analyticsKind: p["analyticsKind"] }
      : { detectorKind: p["detectorKind"] };
  const option = builtin ? (optionsOf(source.camera).find((o) => o.template === template) ?? null) : null;
  const choice: Choice = { key: "", name: source.detector.name, values, option, cameras: 0, models: [] };
  const world = worldOf([to.camera], to.detectors, checks.offline, checks.conflicts);
  const r = refusalOf(choice, to.camera, world, { again: true, stream: 0, enabled: true });
  return r && { text: checks.refusalText(r) };
}

/** Что получит камера to от детектора источника. */
export async function copyTo(source: Source, to: Recipient, checks: Checks): Promise<Result> {
  const { detector } = source;
  const sameKind = to.detectors.filter((d) => same(pairOf(d), pairOf(detector)));
  const skip: Result["skip"] = [];
  if (sameKind.some((d) => d.name === detector.name)) return { skip, refuse: why("exists"), also: [] };
  const p = detector.properties;
  if (p["builtin"] === true && modelOf(to.camera) !== modelOf(source.camera))
    return { skip, refuse: why("builtinModel", { model: modelOf(to.camera) || "—" }), also: [] };
  const refused = refusal(source, to, checks);
  if (refused) return { skip, refuse: refused, also: [] };
  const properties: Record<string, unknown> = { detectorKind: p["detectorKind"] };
  if (p["analyticsKind"] !== undefined) properties["analyticsKind"] = p["analyticsKind"];
  if (p["builtin"] === true) Object.assign(properties, { builtin: true, template: p["template"] });
  for (const field of copiedFields(source)) {
    const r = await pass(field, p[field], source, to, checks);
    if ("why" in r) skip.push({ field, why: r.why });
    else properties[field] = r.v;
  }
  return {
    create: { kind: detector.kind, name: detector.name, parentId: to.camera.uid, properties },
    skip,
    also: sameKind.map((d) => d.name),
  };
}
