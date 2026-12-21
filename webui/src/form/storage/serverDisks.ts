import type { Unit } from "../../core/api/gen/contract.schemas";

/** Диск сервера, как его называет сервер. Чего он не сообщил, того здесь null. */
export interface DiskInfo {
  disk: string;
  sizeBytes: number | null;
  system: boolean;
  removable: boolean;
  freeBytes: number | null;
}
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Диски из `status.observed.disks` сервера. Запись без имени диска пропускаем. */
export function disksOf(observed: unknown): DiskInfo[] {
  if (!Array.isArray(observed)) return [];
  return observed.flatMap((raw: unknown): DiskInfo[] => {
    if (typeof raw !== "object" || raw === null) return [];
    const d = raw as Record<string, unknown>;
    if (typeof d["disk"] !== "string" || d["disk"] === "") return [];
    return [
      {
        disk: d["disk"],
        sizeBytes: num(d["sizeBytes"]),
        system: d["system"] === true,
        removable: d["removable"] === true,
        freeBytes: num(d["freeBytes"]),
      },
    ];
  });
}

/** Том хранилища сервера на одном из его дисков. */
export interface DiskVolume {
  archiveId: string;
  disk: string;
  bytes: number;
}

/**
 * Тома, которые лежат на дисках сервера: том NAS или облака диска сервера не занимает. Выключенный том место занимает.
 * Тома, которые ещё в плане, сюда не попадают: сервер их не создал.
 */
export function diskVolumes(archives: readonly Unit[], volumes: readonly Unit[], onDisk: (kind: string) => boolean) {
  const mine = new Set(archives.filter((a) => onDisk(a.kind)).map((a) => a.uid));
  return volumes.flatMap((v): DiskVolume[] => {
    const { disk, sizeBytes } = v.properties;
    if (v.parentId === null || !mine.has(v.parentId) || typeof disk !== "string") return [];
    return [{ archiveId: v.parentId, disk, bytes: num(sizeBytes) ?? 0 }];
  });
}

export interface Share {
  archiveId: string;
  bytes: number;
}
/** Часть полосы: хранилище, чужие файлы или свободное место. */
export type Part = { kind: "archive"; archiveId: string } | { kind: "other" } | { kind: "free" };
export interface Segment {
  part: Part;
  bytes: number;
  /** Доля полосы, % */
  percent: number;
}

/** Доли полосы. Части вместе не больше объёма: лишнее срезаем поровну, а не вылезаем за край. */
export function segments(sizeBytes: number, parts: readonly { part: Part; bytes: number }[]): Segment[] {
  const used = parts.reduce((sum, p) => sum + p.bytes, 0);
  const scale = sizeBytes > 0 && used > sizeBytes ? sizeBytes / used : 1;
  return parts
    .filter((p) => p.bytes > 0 && sizeBytes > 0)
    .map(({ part, bytes }) => ({ part, bytes, percent: ((bytes * scale) / sizeBytes) * 100 }));
}

export interface DiskRow extends DiskInfo {
  /** Доли хранилищ, в порядке списка хранилищ */
  shares: Share[];
  /** Занято чужими файлами; null — по данным сервера не посчитать */
  otherBytes: number | null;
  /** Нет объёма — нет полосы */
  bar: Segment[] | null;
}
export interface DiskSummary {
  /** null — хотя бы один диск не сообщил объём */
  sizeBytes: number | null;
  /** Всё, что заняли хранилища */
  storageBytes: number;
  /** null — хотя бы один диск не сообщил, сколько на нём свободно */
  freeBytes: number | null;
  shares: Share[];
  /** null — по одному из дисков этого не посчитать */
  otherBytes: number | null;
  /** Полоса — только из полных данных: часть дисков выдала бы себя за все */
  bar: Segment[] | null;
}

function sharesOf(volumes: readonly DiskVolume[], order: readonly string[]): Share[] {
  const sums = new Map<string, number>();
  for (const v of volumes) sums.set(v.archiveId, (sums.get(v.archiveId) ?? 0) + v.bytes);
  const rank = (id: string) => {
    const at = order.indexOf(id);
    return at < 0 ? order.length : at;
  };
  return [...sums]
    .filter(([, bytes]) => bytes > 0)
    .map(([archiveId, bytes]) => ({ archiveId, bytes }))
    .toSorted((a, b) => rank(a.archiveId) - rank(b.archiveId));
}

const archiveParts = (shares: readonly Share[]) =>
  shares.map(({ archiveId, bytes }) => ({ part: { kind: "archive", archiveId } as const, bytes }));

/** Сумма; хотя бы одно слагаемое неизвестно — неизвестна и она. */
const totalOf = (values: readonly (number | null)[]) =>
  values.reduce<number | null>((sum, v) => (sum === null || v === null ? null : sum + v), 0);

/** Диски сервера: строка на диск и итог. order — хранилища сервера в порядке списка. */
export function serverDisks(
  disks: readonly DiskInfo[],
  volumes: readonly DiskVolume[],
  order: readonly string[],
): { rows: DiskRow[]; total: DiskSummary } {
  const rows = disks.map((d): DiskRow => {
    const shares = sharesOf(
      volumes.filter((v) => v.disk === d.disk),
      order,
    );
    const stored = shares.reduce((sum, s) => sum + s.bytes, 0);
    const otherBytes =
      d.sizeBytes === null || d.freeBytes === null ? null : Math.max(0, d.sizeBytes - stored - d.freeBytes);
    return {
      ...d,
      shares,
      otherBytes,
      bar:
        d.sizeBytes === null
          ? null
          : segments(d.sizeBytes, [
              ...archiveParts(shares),
              { part: { kind: "other" }, bytes: otherBytes ?? 0 },
              { part: { kind: "free" }, bytes: d.freeBytes ?? 0 },
            ]),
    };
  });
  const sizeBytes = totalOf(rows.map((r) => r.sizeBytes));
  const shares = sharesOf(
    volumes.filter((v) => disks.some((d) => d.disk === v.disk)),
    order,
  );
  const freeBytes = totalOf(rows.map((r) => r.freeBytes));
  const otherBytes = totalOf(rows.map((r) => r.otherBytes));
  return {
    rows,
    total: {
      sizeBytes,
      storageBytes: shares.reduce((sum, s) => sum + s.bytes, 0),
      freeBytes,
      shares,
      otherBytes,
      bar:
        sizeBytes === null || freeBytes === null || otherBytes === null
          ? null
          : segments(sizeBytes, [
              ...archiveParts(shares),
              { part: { kind: "other" }, bytes: otherBytes },
              { part: { kind: "free" }, bytes: freeBytes },
            ]),
    },
  };
}
