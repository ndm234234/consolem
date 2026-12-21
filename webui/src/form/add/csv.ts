import { csv } from "../../ui/csv";
import { HUB, type Device, type RecordMode } from "./device";

const COLUMNS = [
  "ip",
  "port",
  "vendor",
  "model",
  "login",
  "password",
  "identifier",
  "short",
  "name",
  "lat",
  "lon",
  "azimuth",
  "archive",
  "record",
  "folder",
  "rtsp",
] as const;
export type Column = (typeof COLUMNS)[number];
// Файл без заголовка в 13 столбцов и меньше — порядок Axxon One: без короткого имени, папки и адреса RTSP
const ONE = COLUMNS.filter((c) => c !== "short" && c !== "folder" && c !== "rtsp");

/** Как столбец называют консоль, Axxon One и её журнал — на русском и английском. */
const HEADERS: readonly [Column, RegExp][] = [
  ["ip", /^(ip|ip[- ]?адрес|ip address|lanaddress)$/i],
  ["port", /^(port|порт)$/i],
  ["vendor", /^(vendor|производитель)$/i],
  ["model", /^(model|модель)$/i],
  ["login", /^(user|login|логин)$/i],
  ["password", /^(pass|password|пароль)$/i],
  ["identifier", /^(id|identifier|displayid)$/i],
  ["short", /^(short|короткое имя|short name)$/i],
  ["name", /^(name|имя объекта|название|object name|displayname)$/i],
  ["lat", /^(lat|latitude|широта)$/i],
  ["lon", /^(lon|longitude|долгота)$/i],
  ["azimuth", /^(azimuth|азимут)$/i],
  ["archive", /^(archive|имя архива|archive name|archivename)$/i],
  ["record", /^(record|режим записи|recording mode|bindingmode)$/i],
  ["folder", /^(group|folder|папка)$/i],
  ["rtsp", /^(rtspurl|адрес rtsp|rtsp address)$/i],
];
const MODES: readonly [RecordMode, RegExp][] = [
  ["none", /^(нет|только по правилу|none|no|only by a rule)$/i],
  ["always", /^(всегда|always)$/i],
  ["motion", /^(по движению|по детектору|по событию|motion|on motion)$/i],
  ["sched", /^(по расписанию|sched|on schedule)$/i],
];
const modeOf = (text: string) => MODES.find(([, re]) => re.test(text.trim()))?.[0];

/** Строка файла: что написано в столбцах. */
export type CsvRow = Partial<Record<Column, string>>;

export function parseCsv(text: string): CsvRow[] {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map(splitLine);
  const head = lines[0]?.map((h) => HEADERS.find(([, re]) => re.test(h))?.[0]) ?? [];
  if (head.includes("ip")) return lines.slice(1).map((cells) => fill(head, cells));
  return lines.map((cells) => fill(filled(cells) <= 13 ? ONE : COLUMNS, cells));
}

function fill(columns: readonly (Column | undefined)[], cells: readonly string[]): CsvRow {
  const row: CsvRow = {};
  columns.forEach((column, i) => {
    if (column && cells[i]) row[column] ??= cells[i];
  });
  return repaired(columns, cells, row);
}

// Пример из справки Axxon One теряет одну запятую перед режимом записи: в нём на столбец меньше
function repaired(columns: readonly (Column | undefined)[], cells: readonly string[], row: CsvRow): CsvRow {
  const at = columns.indexOf("record");
  const lost = cells[at - 1];
  if (cells.length !== at || columns[at - 1] !== "archive" || !lost || !modeOf(lost)) return row;
  const next: CsvRow = { ...row, record: lost };
  delete next.archive;
  if (row.azimuth && !/^-?\d+(\.\d+)?$/.test(row.azimuth)) {
    next.archive = row.azimuth;
    delete next.azimuth;
  }
  return next;
}

const filled = (cells: readonly string[]) => cells.findLastIndex((c) => c !== "") + 1;

function splitLine(line: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    if (c === '"') quoted = !quoted;
    else if (c === "\\" && line[i + 1] === ",") {
      cell += ",";
      i++;
    } else if (c === "," && !quoted) {
      out.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  return [...out, cell.trim()];
}

/** Текст файла: UTF-8 или UTF-32, в котором его пишет Axxon One. */
export function decodeCsv(buffer: ArrayBuffer): string {
  const view = new DataView(buffer);
  const mark = buffer.byteLength >= 4 ? view.getUint32(0) : 0;
  if (mark !== 0xfffe0000 && mark !== 0x0000feff) return new TextDecoder().decode(buffer);
  const codes = Array.from({ length: Math.floor(buffer.byteLength / 4) - 1 }, (_, i) =>
    view.getUint32(4 + i * 4, mark === 0xfffe0000),
  );
  return codes.map((c) => String.fromCodePoint(c)).join("");
}

type CsvProblem = "identifier" | "archive" | "folder" | "twice";
export interface CsvDevice {
  device: Partial<Device>;
  /** Нет адреса, производителя или модели: строку не берут */
  skip: boolean;
  problems: CsvProblem[];
}
interface Known {
  /** Код вида камеры */
  camera: string;
  vendor: (name: string) => string | null;
  /** uid по имени; "" — такого нет, null — оттуда камере до него не достать */
  archive: (name: string) => string | null;
  folder: (name: string) => string | null;
  /** Имя, если в файле его нет */
  name: (row: CsvRow, n: number, hub: boolean) => string;
}
/** Строки файла → устройства. */
export function csvDevices(rows: readonly CsvRow[], known: Known): CsvDevice[] {
  const seen = new Set<string>();
  return rows.map((row, i) => {
    const vendor = known.vendor(row.vendor ?? "") ?? row.vendor ?? "";
    const archive = row.archive ? known.archive(row.archive) : "";
    const folder = row.folder ? known.folder(row.folder) : "";
    const problems: CsvProblem[] = [];
    if (row.identifier && !isAuto(row.identifier) && !/^\w+$/.test(row.identifier)) problems.push("identifier");
    if (archive === null) problems.push("archive");
    if (folder === null) problems.push("folder");
    const skip = !row.rtsp && !(row.vendor && row.model && (row.ip || /^virtual$/i.test(row.vendor)));
    const address = row.rtsp ?? (row.ip ? `${row.ip}:${row.port ?? "80"}` : "");
    if (!skip && address && seen.has(address)) problems.push("twice");
    seen.add(address);
    const hub = hubModel(vendor, row.model ?? "");
    const { record, identifier = "", ...text } = row;
    const device: Partial<Device> = {
      ...text,
      ...(!skip && { name: row.name ?? known.name(row, i + 1, hub) }),
      kind: hub ? HUB : known.camera,
      vendor,
      identifier: isAuto(identifier) ? "" : identifier,
      archive: archive ?? "",
      folder: folder ?? "",
      record: modeOf(record ?? "") ?? (archive ? "motion" : "none"),
    };
    if (isAuto(text.login ?? "")) device.login = "";
    return { device, skip, problems };
  });
}
/** Регистратор и плату узнают по модели. */
const hubModel = (vendor: string, model: string) =>
  /^moxa$/i.test(vendor) || /\b(NVR|DVR|XVR|E1214|E1210|SIP)\b/i.test(model);
const isAuto = (text: string) => /^(авто|auto)$/i.test(text.trim());

/** Файл с заголовком: образец. */
export const csvSample = (headers: Record<Column, string>, rows: readonly CsvRow[]) =>
  csv([headers, ...rows].map((row) => COLUMNS.map((c) => row[c] ?? "")));
