import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDeletions } from "../../../core/deletion/deletion";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allUnits, unitsByIds } from "../../../core/units/lists";
import { modelOf } from "../../../core/units/modelOf";
import { serverOf } from "../MainFields";

/** Детектор, которому можно отдать настройки. */
export interface Recipient {
  unit: Unit;
  camera: Unit;
  server: string;
  model: string;
}
const kindOf = ({ properties: p }: Unit) =>
  JSON.stringify([p["detectorKind"] ?? null, p["analyticsKind"] ?? null, p["builtin"] === true]);

/** Детекторы того же вида в домене источника. Окно каждый раз читает их с сервера. */
export function useRecipients(source: Unit, enabled: boolean) {
  const { limits } = useSystem();
  const deletions = useDeletions();
  const query = useQuery({
    queryKey: ["units", "detectors", source.domainId ?? "", kindOf(source)],
    enabled,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const all = await allUnits({
        implements: "vms.detector/1",
        ...(source.domainId && { domainId: source.domainId }),
      });
      const units = all.filter((u) => u.domainId === source.domainId && kindOf(u) === kindOf(source));
      const ids = (list: readonly (string | null | undefined)[]) => [...new Set(list.flatMap((id) => id ?? []))];
      const cameras = await unitsByIds(ids(units.map((u) => u.parentId)), limits.idsMax);
      const byId = new Map(cameras.map((u) => [u.uid, u]));
      const cameraOf = (u: Unit) => byId.get(u.parentId ?? "");
      const servers = await unitsByIds(ids(units.map((u) => serverOf(u, cameraOf(u) ?? null))), limits.idsMax);
      const names = new Map(servers.map((u) => [u.uid, u.name]));
      return units.flatMap((unit): Recipient[] => {
        const camera = cameraOf(unit);
        if (!camera) return [];
        return [{ unit, camera, server: names.get(serverOf(unit, camera) ?? "") ?? "", model: modelOf(camera) }];
      });
    },
  });
  const all = query.data ?? [];
  const gone = new Set(deletions.flatMap((d) => d.ids));
  const model = all.find((r) => r.unit.uid === source.uid)?.model ?? "";
  // Встроенный детектор настраивает камера: подходят камеры той же модели
  const suits = (r: Recipient) => source.properties["builtin"] !== true || (model !== "" && r.model === model);
  const list = all.filter(
    (r) => r.unit.uid !== source.uid && !gone.has(r.unit.uid) && !gone.has(r.camera.uid) && suits(r),
  );
  return { list, reading: query.isLoading, failed: query.isError, retry: () => void query.refetch() };
}
