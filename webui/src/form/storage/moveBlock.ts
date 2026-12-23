import type { QueryClient } from "@tanstack/react-query";
import type { Draft } from "../../core/draft/draft";
import { drafts } from "../../core/draft/drafts";
import type { MessageKey } from "../../core/i18n/languages";
import type { System } from "../../core/kinds/system";
import { unitQuery } from "../../core/units/queries";
import { draftValues } from "../useUnitSchema";
import { leftQuery } from "./useFound";
import { asksRecords, disksOf, onDisk, placeOf, storagesQuery, volumesNow } from "./useVolumes";
import { isMoved, moveProblem } from "./volume";

/** План открывают и «Применить» нажимают подряд: второй раз сервер весь диск не обходит. */
const PLAN_TIME = 10_000;
/**
 * Почему перенос созданного тома не пускать в план. Карточка говорит об этом сама, но правку делают и во «Всех
 * параметрах», а план открывают и с другого объекта. Сервер о записях не ответил — об этом говорит примечание плана.
 */
export async function moveBlock(draft: Draft, system: System, client: QueryClient): Promise<MessageKey | null> {
  const { base: self } = draft;
  const now = draftValues(self, draft);
  if (self.parentId === null || !isMoved(now, self.properties)) return null;
  const place = placeOf(system, await client.query(unitQuery(self.parentId)));
  const { serverId, domainId } = place;
  if (place.address !== "disk" || place.object || serverId === null || domainId === null) return null;
  if (!system.can("listUnits")) return null;
  const [server, archives, volumes] = await Promise.all([
    client.query(unitQuery(serverId)),
    client.query(storagesQuery(system, "vms.archive/1", domainId)),
    client.query(storagesQuery(system, "vms.volume/1", domainId)),
  ]);
  const all = disksOf(system, place, { server, archives, volumes, steps: drafts.getState().steps }, self);
  const disk = all.find((d) => d.disk === now["disk"]);
  if (!disk) return null;
  const query = asksRecords(disk, self) ? leftQuery(system, place, disk.disk, volumesNow(volumes)) : null;
  const found = query ? await client.query({ ...query, staleTime: PLAN_TIME, gcTime: PLAN_TIME }).catch(() => []) : [];
  return moveProblem(now, self.properties, { ...disk, left: onDisk(found, disk.disk) });
}
