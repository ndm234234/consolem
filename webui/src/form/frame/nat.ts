import type { Unit } from "../../core/api/gen/contract.schemas";

// ── Камера за NAT (vms.camera/1, status.observed.direct: false) ──
// Консоль не достаёт до неё напрямую: живое видео идёт из её кластера, поворота арендой и записи положения пресета нет

/** Камера за NAT: поворот и запись положения пресета отсюда недоступны. */
export const behindNat = (unit: Pick<Unit, "status">) => unit.status?.observed?.["direct"] === false;
