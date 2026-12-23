// ── Настройки детектора на другой детектор или камеру: что не переходит и почему ──
// Правила dacPass старой (js/det-actions.js). Их читают «Применить к другим…» камеры (cards/vms.camera/copy) и детектора
// (cards/vms.detector/actions): docs/react-decisions.md, К-4 и ОД-1
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";

/** Не копируются никогда: вид задаёт новый детектор сам, сервер — камера, «Включён» — новый включён */
export const NEVER: ReadonlySet<string> = new Set([
  "detectorKind",
  "analyticsKind",
  "builtin",
  "template",
  "serverId",
  "enabled",
  "trackedObjectsMax",
]);
/** Зоны и размеры на кадре: их задают по кадру каждой камеры */
export const VISUAL: ReadonlySet<string> = new Set([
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
/** Ответ сервера о файле нейросети. */
export type FileCheck = { processors?: readonly string[] } | { error: unknown; notFound: boolean };
/** Что спросить у сервера и какими словами назвать. */
export interface FieldChecks {
  /** neural.checkModel на сервере получателя: один файл на сервере — один запрос на окно */
  file: (server: ServerFacts, path: string) => Promise<FileCheck>;
  /** Сервер внешнего распознавателя */
  recognizerServer: (uid: string) => Promise<string | undefined>;
  /** Подписи значений: устройство декодера, процессор */
  valueText: (field: string, value: unknown) => string;
  /** Текст ошибки сервера */
  problemText: (error: unknown) => string;
}
/** Куда переходит поле: сервер получателя, тот же ли домен, потоки камер источника и получателя. */
export interface Passing {
  server: ServerFacts | null;
  sameDomain: boolean;
  from: readonly Unit[];
  to: readonly Unit[];
}

/** Есть ли на сервере такое устройство: процессор и «Автоматически» есть всегда. */
export const kindOk = (server: ServerFacts, kind: unknown) =>
  kind === "auto" || kind === "cpu" || server.devices.some((d) => d.kind === kind);
export const why = (key: WhyKey, params?: Record<string, string>): Why => (params ? { key, params } : { key });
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
export async function pass(
  field: string,
  value: unknown,
  { server, sameDomain, from, to }: Passing,
  checks: FieldChecks,
): Promise<{ v: unknown } | { why: Why }> {
  if (value === undefined || value === null) return { v: value };
  if (field === "lists" && !sameDomain) return { why: why("listsDomain") };
  if (field === "decoder" && server && !kindOk(server, value))
    return { why: why("noDevice", { srv: server.name, dev: checks.valueText(field, value) }) };
  if (field === "processor" && server && !server.devices.some((d) => d.id === value))
    return {
      why: why("noDevice", { srv: server.name, dev: typeof value === "string" ? value : JSON.stringify(value) }),
    };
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
  if (field === "stream") return streamOf(value, from, to);
  return { v: value };
}
