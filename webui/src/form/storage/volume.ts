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
}
export interface Disk {
  disk: string;
  sizeBytes: number;
  system: boolean;
  /** Свободно этому тому; null — сервер не сообщает */
  free: number | null;
  /** Диск занят: раздел хранилища или уже есть том этого хранилища */
  taken: { by: string | null } | null;
  /** Сколько на диске других томов */
  others: number;
}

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
  const free = disks.toSorted((a, b) => Number(a.system) - Number(b.system)).find((d) => !d.taken);
  const picked = disks.find((d) => d.disk === edits["disk"]) ?? free;
  if (!picked) return null;
  const { disk } = picked;
  // Папку ввели, а о размещении не сказали — том в папке
  const wantsPart = edits["mode"] === undefined ? edits["dir"] === undefined : edits["mode"] === "part";
  if (!object && wantsPart && !picked.others && !picked.system)
    return { disk, mode: "part", sizeBytes: picked.sizeBytes };
  const size = { sizeBytes: "sizeBytes" in edits ? edits["sizeBytes"] : DEFAULT_SIZE };
  const usual = usualFolder(place, disk);
  if (!object)
    return freePlace(taken, { disk, mode: "file", dir: edits["dir"] ?? usual, file: `${name}.afs`, ...size });
  // Папку, которую ввёл человек, консоль не меняет: занятую она назовёт занятой
  if (edits["dir"] !== undefined) return { disk, mode: "dir", dir: edits["dir"], ...size };
  return freePlace(taken, { disk, mode: "dir", dir: inside(usual, name), ...size });
}
const toDisk = (dir: unknown, disk: unknown) => str(dir).replace(/^[A-Z]:/i, str(disk));
/** Человек сменил поле нового тома. С новым диском остаются размещение, которое он видел, и папка, которую он ввёл. */
export const editNew = (edits: VolumeProps, change: VolumeProps, seen: VolumeProps): VolumeProps => ({
  ...edits,
  ...("disk" in change && seen["mode"] === "file" && { mode: "file" }),
  ...change,
  ...("disk" in change && edits["dir"] !== undefined && { dir: toDisk(edits["dir"], change["disk"]) }),
});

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
  if (address === "disk" && p["mode"] === "part") return null;
  if (address === "disk" && !has("dir")) return "stor.block.dir";
  if (address === "nas") {
    const bad = nasProblem(p);
    if (bad) return bad;
  }
  if (address === "bucket") {
    if (!has("bucket")) return provider === "azure" ? "stor.block.container" : "stor.block.bucket";
    if (provider === "minio" && !has("host")) return "stor.block.host";
    if (provider === "s3c" && !has("endpoint")) return "stor.block.endpoint";
  }
  const free = address === "disk" ? (disks.find((d) => d.disk === p["disk"])?.free ?? null) : null;
  const size = sizeProblem(p["sizeBytes"], free);
  return size && size !== "big" ? BLOCK_SIZE[size] : null;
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
