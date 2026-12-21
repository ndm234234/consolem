import type { Unit } from "../../core/api/gen/contract.schemas";
import { isFailover } from "./failover";

/** Состояние тома, при котором хранилище ещё не готово: так его называет сама консоль (`vol.state.*`). */
export type Waiting = "format" | "open" | "off" | "maint" | "broken" | "unfmt" | "error";
const WAITING: readonly string[] = ["format", "open", "off", "maint", "broken", "unfmt", "error"];

export interface ArchiveFacts {
  volumes: number;
  sizeBytes: number;
  /** Занято, %; null — сервер не сообщает */
  used: number | null;
  /** Камерам писать некуда: все включённые тома — «Только чтение» */
  noWrite: boolean;
  state: "error" | "maint" | "closed" | "ok";
}

/** Хранилище подробнее: байты, готовность, временный архив. */
export interface ArchiveDetails extends ArchiveFacts {
  /** Занято, байт: от тома, а если том сообщает только процент, то из процента; null — нечем считать */
  usedBytes: number | null;
  /** Байты посчитаны из процента или не от всех томов: консоль пишет «около» */
  approx: boolean;
  /** Защищено от перезаписи, байт; null — ни один том этого не сообщает */
  protectedBytes: number | null;
  /** Есть включённый готовый том; временный архив резервного сервера готов всегда */
  ready: boolean;
  /** Временный архив резервного сервера */
  failover: boolean;
  /** Что с первым включённым томом, если готового нет; нет томов — null */
  waiting: Waiting | null;
}

const isWaiting = (state: unknown): state is Waiting => typeof state === "string" && WAITING.includes(state);

/** Хранилище по его томам. */
export function factsOf(archive: Unit, volumes: readonly Unit[]): ArchiveDetails {
  const own = volumes.filter((v) => v.parentId === archive.uid);
  const on = own.filter((v) => v.properties["enabled"] !== false);
  const size = (v: Unit) => Number(v.properties["sizeBytes"] ?? 0);
  const observed = (v: Unit, name: string) => {
    const value = v.status?.observed?.[name];
    return typeof value === "number" ? value : null;
  };
  const percent = (v: Unit) => observed(v, "usedPercent");
  // Байты тома; нет их, а процент есть — из процента
  const bytesOf = (v: Unit) => {
    const exact = observed(v, "usedBytes");
    if (exact !== null) return { bytes: exact, approx: false };
    const p = percent(v);
    return p === null ? null : { bytes: (size(v) * p) / 100, approx: true };
  };
  const counted = on.flatMap((v) => bytesOf(v) ?? []);
  const sizeBytes = on.reduce((sum, v) => sum + size(v), 0);
  const usedBytes = counted.reduce((sum, c) => sum + c.bytes, 0);
  const known = !own.length || own.some((v) => bytesOf(v) !== null);
  const reported = on.flatMap((v) => observed(v, "protectedBytes") ?? []);
  const is = (state: string) => own.some((v) => v.properties["state"] === state);
  const failover = isFailover(archive);
  const ready = on.some((v) => v.properties["state"] === undefined || v.properties["state"] === "ready");
  const firstNot = on.find((v) => isWaiting(v.properties["state"]))?.properties["state"];
  return {
    volumes: own.length,
    sizeBytes,
    used: known ? Math.round(sizeBytes ? (usedBytes / sizeBytes) * 100 : 0) : null,
    usedBytes: counted.length ? usedBytes : null,
    approx: counted.length < on.length || counted.some((c) => c.approx),
    protectedBytes: reported.length ? reported.reduce((sum, n) => sum + n, 0) : null,
    noWrite: on.length > 0 && on.every((v) => v.properties["writeStopped"] === true),
    state:
      is("error") || own.some((v) => v.status?.link === "offline")
        ? "error"
        : is("maint")
          ? "maint"
          : // Во временный архив пишет сам сервер: «Не принимает» о нём неправда
            archive.properties["admits"] === false && !failover
            ? "closed"
            : "ok",
    ready: failover || ready,
    failover,
    waiting: isWaiting(firstNot) ? firstNot : own.length && !on.length ? "off" : null,
  };
}
