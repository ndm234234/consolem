import type { Unit } from "../../core/api/gen/contract.schemas";

/** Временный архив резервного сервера: его создал сам сервер, человек его не меняет. */
export const isFailover = (archive: Pick<Unit, "status">) => archive.status?.observed?.["failover"] === true;
