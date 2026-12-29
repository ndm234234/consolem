import { useQuery } from "@tanstack/react-query";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds } from "../../../core/units/lists";
import { camerasOf } from "../archives";

type Values = Readonly<Record<string, unknown>>;
export interface Cameras {
  /** Свойства камер; `null` — заранее не известны: область или событие от любого объекта */
  list: Values[] | null;
  /** Ещё читаются */
  reading: boolean;
}
/** Камеры, над которыми работает шаг, — с архивами и обходами. */
export function useCameras(uids: readonly string[], strict = false): Cameras {
  const system = useSystem();
  const { data, isPending } = useQuery({
    queryKey: ["units", "ruleCameras", uids],
    enabled: uids.length > 0,
    queryFn: () => unitsByIds(uids, system.limits.idsMax),
  });
  const read = (uid: string) => data?.find((u) => u.uid === uid);
  return {
    list: camerasOf(uids, read, (kind) => isOf(system, kind, "vms.camera/1"), strict),
    reading: uids.length > 0 && isPending,
  };
}
