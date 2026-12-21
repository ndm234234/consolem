import type { Unit } from "../../core/api/gen/contract.schemas";

export interface ArchiveFacts {
  volumes: number;
  sizeBytes: number;
  /** Занято, %; null — сервер не сообщает */
  used: number | null;
  /** Камерам писать некуда: все включённые тома — «Только чтение» */
  noWrite: boolean;
  state: "error" | "maint" | "closed" | "ok";
}

/** Хранилище по его томам. */
export function factsOf(archive: Unit, volumes: readonly Unit[]): ArchiveFacts {
  const own = volumes.filter((v) => v.parentId === archive.uid);
  const on = own.filter((v) => v.properties["enabled"] !== false);
  const size = (v: Unit) => Number(v.properties["sizeBytes"] ?? 0);
  const percent = (v: Unit) => v.status?.observed?.["usedPercent"];
  const sizeBytes = on.reduce((sum, v) => sum + size(v), 0);
  const usedBytes = on.reduce((sum, v) => sum + (size(v) * Number(percent(v) ?? 0)) / 100, 0);
  const known = !own.length || own.some((v) => typeof percent(v) === "number");
  const is = (state: string) => own.some((v) => v.properties["state"] === state);
  return {
    volumes: own.length,
    sizeBytes,
    used: known ? Math.round(sizeBytes ? (usedBytes / sizeBytes) * 100 : 0) : null,
    noWrite: on.length > 0 && on.every((v) => v.properties["writeStopped"] === true),
    state:
      is("error") || own.some((v) => v.status?.link === "offline")
        ? "error"
        : is("maint")
          ? "maint"
          : archive.properties["admits"] === false
            ? "closed"
            : "ok",
  };
}
