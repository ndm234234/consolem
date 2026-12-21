import type { Unit } from "../api/gen/contract.schemas";
import { isRecord } from "../draft/draft";

/** У камеры есть своё хранилище, хотя бы одно: то же судит отбор noArchive. Строку readOnly ведёт сервер, она не считается. */
export function isStored({ properties }: Pick<Unit, "properties">): boolean {
  const { archiveId, extraArchives } = properties;
  const own = Array.isArray(extraArchives) && extraArchives.some((x) => isRecord(x) && x["readOnly"] !== true);
  return (typeof archiveId === "string" && archiveId !== "") || own;
}
