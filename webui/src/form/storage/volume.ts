import type { MessageKey } from "../../core/i18n/languages";
import { sizeProblem, GB, TB, type SizeProblem } from "./size";

/** Свойства тома, как их знает контракт. */
export type VolumeProps = Readonly<Record<string, unknown>>;
export const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Хранилище, чей это том. */
export interface VolumePlace {
  address: "disk" | "nas" | "bucket";
  provider: string | null;
  /** Объектное хранилище пишет в папку, блочное — в раздел или файл */
  object: boolean;
  serverId: string | null;
  domainId: string | null;
  /** Вид хранилища */
  kind: string;
  /** Хранилище; нет — его ещё создают */
  archiveId: string | null;
  name: string;
  /** Хранилище с шифрованием: новый том тоже предлагаем шифровать */
  encrypted?: boolean;
}
/** Том с записями, который нашёл сервер. */
export interface FoundVolume {
  disk: string;
  mode: "part" | "file" | "dir";
  dir?: string;
  file?: string;
  sizeBytes: number;
  storage: "block" | "object";
  recordsFrom: string;
  recordsTo: string;
  archiveName: string;
  serverName: string;
  /** false — записи другого сервера консоль не покажет */
  recordsVisible?: boolean;
}

export interface Disk {
  disk: string;
  /** null — сервер не сообщает */
  sizeBytes: number | null;
  system: boolean;
  removable: boolean;
  /** Сервер может писать на диск; о праве не сказал — считаем, что может */
  writable: boolean;
  /** Свободно этому тому; null — сервер не сообщает */
  free: number | null;
  /** Диск занят: раздел хранилища или уже есть том этого хранилища */
  taken: { by: string | null } | null;
  /** Сколько на диске других томов */
  others: number;
  /** Записи на диске, которых нет ни в одном хранилище; нет поля — консоль о них не спрашивала */
  left?: readonly FoundVolume[];
}

/** На диск можно поставить том. */
export const isUsable = (d: Disk) => !d.taken && d.writable && !isEmpty(d);
/** Пустой привод: размер известен, и он 0. */
export const isEmpty = (d: Disk) => d.sizeBytes !== null && d.sizeBytes <= 0;
/** Что мешает занять диск разделом целиком. */
export const partBlock = (d: Disk): "system" | "removable" | "others" | "left" | null =>
  d.system ? "system" : d.removable ? "removable" : d.others ? "others" : d.left?.length ? "left" : null;
/** Записи занимают раздел целиком: файловой системы на диске нет, новый том на него не поставить. */
export const isLeftWhole = (d: Disk) => d.left?.some((f) => f.mode === "part") === true;
/** Созданный том переносят: на другой диск или на весь свой. */
export const isMoved = (now: VolumeProps, was: VolumeProps) =>
  now["disk"] !== was["disk"] || (now["mode"] === "part" && was["mode"] !== "part");
/** Почему созданный том нельзя перенести на этот диск; null — можно. */
export function moveProblem(now: VolumeProps, was: VolumeProps, disk: Disk): MessageKey | null {
  if (!isMoved(now, was)) return null;
  if (now["disk"] !== was["disk"] && !isUsable(disk)) return "stor.block.diskClosed";
  if (isLeftWhole(disk)) return "stor.move.leftWhole";
  const block = now["mode"] === "part" ? partBlock(disk) : null;
  return block && `stor.move.${block}`;
}
/** Корень диска: здесь сервер ищет записи по всему диску. На Linux диск — папка, где он подключён. */
export const diskRoot = (disk: string) => (disk.startsWith("/") ? disk : `${disk}\\`);

export type FileProblem = "empty" | "chars" | "ext";
const EXT = /\.([a-z][a-z0-9]{1,4})$/i;
/** Имя файла тома: расширение .afs добавляет консоль. */
export function volumeFile(typed: string): string {
  const name = typed.trim();
  return !name || EXT.test(name) ? name : `${name.replace(/\.+$/, "")}.afs`;
}
export function fileProblem(file: unknown): FileProblem | null {
  const name = str(file).trim();
  if (!name || /^\.afs$/i.test(name)) return "empty";
  if (/[\\/:*?"<>|]/.test(name)) return "chars";
  return /\.afs$/i.test(name) ? null : "ext";
}

/** Ключ шифрования тома: 32 байта. */
export const isKey = (key: unknown) => /^[0-9a-f]{64}$/i.test(str(key));

export const REGIONS: Readonly<Record<string, string[]>> = {
  s3: ["eu-central-1", "eu-west-1", "us-east-1", "us-west-1", "ap-southeast-1"],
  wasabi: ["eu-central-1", "eu-west-1", "us-east-1", "us-west-1"],
  huawei: ["ru-moscow-1", "ap-southeast-1", "cn-north-4"],
  lyve: ["us-east-1", "us-west-1", "eu-west-1"],
};

/** Имя тома: где он лежит. */
export function volumeName({ address, provider }: Pick<VolumePlace, "address" | "provider">, p: VolumeProps): string {
  const disk = str(p["disk"]);
  const dir = str(p["dir"]);
  const file = str(p["file"]);
  if (address === "bucket") {
    const path = `${str(p["bucket"])}/${str(p["path"])}`;
    if (provider === "azure") return `azure://${path}`;
    if (provider === "minio") return `${str(p["host"])}:${String(Number(p["port"] ?? 9000))}/${path}`;
    if (provider === "s3c") return `${str(p["endpoint"]).replace(/^https?:\/\/|\/$/g, "")}/${path}`;
    return `s3://${path}`;
  }
  if (p["mode"] === "dir") return dir || disk;
  if (address === "nas") return file ? `${disk}\\${file}` : disk;
  return p["mode"] === "file" ? `${dir || disk}\\${file}` : disk;
}

/** Место на дисках сервера, где уже лежит том. */
export interface TakenPlace {
  /** Хранилище, чей это том */
  owner: string;
  /** Тома в системе нет, на диске остались его записи */
  left: boolean;
  properties: VolumeProps;
}
/** Одно и то же место в разной записи. На Linux путь начинается с «/», и регистр в нём важен. */
export function pathKey(path: unknown): string {
  const text = str(path).trim();
  const key = text.replace(/[\\/]+/g, "\\").replace(/\\$/, "");
  return text.startsWith("/") ? key : key.toLowerCase();
}
/** Чей том уже здесь. Папка объектного тома — только его; в папке блочных томов у каждого свой файл. */
export function takenBy(taken: readonly TakenPlace[], p: VolumeProps): TakenPlace | null {
  const dir = pathKey(p["dir"]);
  if (!dir || p["mode"] === "part") return null;
  const here = taken.filter((x) => x.properties["mode"] !== "part" && pathKey(x.properties["dir"]) === dir);
  const bothFiles = (x: TakenPlace) => x.properties["mode"] === "file" && p["mode"] === "file";
  return here.find((x) => !bothFiles(x) || pathKey(x.properties["file"]) === pathKey(p["file"])) ?? null;
}
/** Место занято — рядом, с номером: «Axxon-2». */
function freePlace(taken: readonly TakenPlace[], p: VolumeProps): VolumeProps {
  const key = p["mode"] === "file" ? "file" : "dir";
  const [, name = "", ext = ""] =
    /^(.*?)(\.afs)?$/i.exec(
      str(p[key])
        .trim()
        .replace(/[\\/]+$/, ""),
    ) ?? [];
  // Номер файла не поможет, когда вся папка — чужого объектного тома: её консоль назовёт занятой
  const more = taken.map((_, i) => ({ ...p, [key]: `${name}-${i + 2}${ext}` }));
  return [p, ...more].find((x) => !takenBy(taken, x)) ?? p;
}
/** На Linux диск — папка, где он подключён. */
const inside = (dir: string, name: string) =>
  dir.startsWith("/") ? `${dir.replace(/\/$/, "")}/${name}` : `${dir}\\${name}`;
/** Папка, в которой консоль сама выбирает место тома. */
export const usualFolder = ({ object }: Pick<VolumePlace, "object">, disk: string) =>
  inside(disk, object ? "AxxonArchive" : "Axxon");

/** Диск нового тома: выбранный человеком или первый свободный. */
export function pickDisk(disks: readonly Disk[], edits: VolumeProps): Disk | undefined {
  const last = (d: Disk) => Number(d.system) * 2 + Number(d.removable);
  return disks.find((d) => d.disk === edits["disk"]) ?? disks.toSorted((a, b) => last(a) - last(b)).find(isUsable);
}

const DEFAULT_SIZE = 500 * GB;
/** Новый том: что выбрал человек, остальное — как удобнее. null — свободного диска нет. */
export function newVolume(
  place: VolumePlace,
  disks: readonly Disk[],
  siblings: readonly VolumeProps[],
  edits: VolumeProps,
  taken: readonly TakenPlace[],
): VolumeProps | null {
  const { address, provider, object } = place;
  const name = place.name.replace(/[\\/:*?"<>|]/g, "");
  if (address === "nas") return { disk: "", login: "", sizeBytes: TB, ...edits };
  if (address === "bucket") {
    const first = siblings[0] ?? {};
    const same = Object.fromEntries(
      ["bucket", "keyId", "host", "account", "endpoint"].flatMap((k) =>
        first[k] === undefined ? [] : [[k, first[k]]],
      ),
    );
    return {
      ...same,
      disk: provider ?? "s3",
      sizeBytes: first["sizeBytes"] ?? 10 * TB,
      path: siblings.length ? `vms/vol${siblings.length + 1}` : "vms",
      ...(provider !== "azure" && { region: first["region"] ?? REGIONS[provider ?? "s3"]?.[0] ?? "" }),
      ...(provider === "minio" && { port: first["port"] ?? 9000, proto: first["proto"] ?? "https" }),
      ...(provider === "s3c" && { style: first["style"] ?? "path" }),
      ...edits,
    };
  }
  const picked = pickDisk(disks, edits);
  if (!picked) return null;
  const { disk } = picked;
  // Папку ввели, а о размещении не сказали — том в папке
  const wantsPart =
    edits["mode"] === undefined ? edits["dir"] === undefined && edits["file"] === undefined : edits["mode"] === "part";
  if (!object && wantsPart && !partBlock(picked)) {
    return { disk, mode: "part", ...(picked.sizeBytes !== null && { sizeBytes: picked.sizeBytes }) };
  }
  const size = { sizeBytes: "sizeBytes" in edits ? edits["sizeBytes"] : DEFAULT_SIZE };
  const usual = usualFolder(place, disk);
  if (!object) {
    const place = { disk, mode: "file", dir: edits["dir"] ?? usual, ...size };
    // Имя, которое ввёл человек, консоль не меняет: занятое она назовёт занятым
    if (edits["file"] !== undefined) return { ...place, file: edits["file"] };
    return freePlace(taken, { ...place, file: `${name}.afs` });
  }
  // Папку, которую ввёл человек, консоль не меняет: занятую она назовёт занятой
  if (edits["dir"] !== undefined) return { disk, mode: "dir", dir: edits["dir"], ...size };
  return freePlace(taken, { disk, mode: "dir", dir: inside(usual, name), ...size });
}
/** Шифрование нового тома. Хранилище его не умеет — в томе о нём ни слова. */
export function withCrypt(value: VolumeProps | null, edits: VolumeProps, can: boolean, usual = false) {
  if (!value) return null;
  const rest = Object.fromEntries(Object.entries(value).filter(([k]) => k !== "encrypted" && k !== "encryptionKey"));
  if (!can || (edits["encrypted"] ?? usual) !== true) return rest;
  return {
    ...rest,
    encrypted: true,
    ...(edits["encryptionKey"] !== undefined && { encryptionKey: edits["encryptionKey"] }),
  };
}
const toDisk = (dir: unknown, disk: unknown) => str(dir).replace(/^[A-Z]:/i, str(disk));
/** Человек сменил поле нового тома. С новым диском остаются размещение, которое он видел, и папка, которую он ввёл. */
export function editNew(edits: VolumeProps, change: VolumeProps, seen: VolumeProps, picked?: Disk): VolumeProps {
  // Файл выбрала консоль: на прежнем диске записи. Человек размер не вводил — на новом диске всё по умолчанию
  const byConsole = !!picked?.left?.length && edits["mode"] === undefined && edits["sizeBytes"] === undefined;
  return {
    ...edits,
    ...("disk" in change && seen["mode"] === "file" && !byConsole && { mode: "file" }),
    ...change,
    ...("disk" in change && edits["dir"] !== undefined && { dir: toDisk(edits["dir"], change["disk"]) }),
  };
}

/** Том переносят: смена диска или размещения меняет и остальное — папку, файл, размер раздела. */
export function changeVolume(
  place: Pick<VolumePlace, "address" | "name">,
  now: VolumeProps,
  change: VolumeProps,
  disks: readonly Disk[],
): VolumeProps {
  if (place.address !== "disk") return change;
  const next = { ...now, ...change };
  const more: Record<string, unknown> = { ...change };
  const disk = str(next["disk"]);
  if ("disk" in change && next["dir"]) more["dir"] = toDisk(next["dir"], disk);
  if (("disk" in change || "mode" in change) && next["mode"] === "part") {
    const size = disks.find((d) => d.disk === disk)?.sizeBytes;
    if (size) more["sizeBytes"] = size;
  }
  if (change["mode"] === "file") {
    more["dir"] = str(next["dir"]) || `${disk}\\Axxon`;
    more["file"] = str(next["file"]) || `${place.name.replace(/[\\/:*?"<>|]/g, "")}.afs`;
  }
  return more;
}

const NAS_PATH = /^(\\\\|\/\/)[^\\/]+(?:[\\/][^\\/]+)+[\\/]*$/;
export const isNasPath = (path: string) => NAS_PATH.test(path.trim());
/** Один и тот же путь NAS в разной записи. */
export const nasKey = (path: unknown) => str(path).trim().replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();

/** Что не даёт взять том; null — всё в порядке. */
export function volumeProblem(
  { address, provider }: Pick<VolumePlace, "address" | "provider">,
  p: VolumeProps | null,
  disks: readonly Disk[],
): MessageKey | null {
  if (!p) return "stor.block.noDisk";
  const has = (key: string) => str(p[key]).trim() !== "";
  if (address === "disk" && !has("disk")) return "stor.block.noDisk";
  // Диск выбрали раньше, чем сервер сказал, что писать на него нельзя
  const picked = address === "disk" ? disks.find((d) => d.disk === p["disk"]) : undefined;
  if (picked && !isUsable(picked)) return "stor.block.diskClosed";
  if (picked && isLeftWhole(picked)) return "stor.block.diskLeft";
  if (address === "disk" && p["mode"] === "part") return null;
  if (address === "disk" && !has("dir")) return "stor.block.dir";
  if (address === "disk" && p["mode"] === "file" && fileProblem(p["file"])) return "stor.block.file";
  if (address === "nas") {
    const bad = nasProblem(p);
    if (bad) return bad;
  }
  if (address === "bucket") {
    if (!has("bucket")) return provider === "azure" ? "stor.block.container" : "stor.block.bucket";
    if (provider === "minio" && !has("host")) return "stor.block.host";
    if (provider === "s3c" && !has("endpoint")) return "stor.block.endpoint";
  }
  const size = sizeProblem(p["sizeBytes"], picked?.free ?? null);
  if (size && size !== "big") return BLOCK_SIZE[size];
  return p["encrypted"] === true && !isKey(p["encryptionKey"]) ? "stor.block.key" : null;
}
const BLOCK_SIZE: Record<Exclude<SizeProblem, "big">, MessageKey> = {
  none: "stor.size.none",
  small: "stor.size.small",
  noRoom: "stor.block.noRoom",
};

export function nasProblem(p: VolumeProps): MessageKey | null {
  if (!str(p["disk"]).trim() || !str(p["login"]).trim()) return "stor.block.nas";
  return isNasPath(str(p["disk"])) ? null : "stor.nas.format";
}
